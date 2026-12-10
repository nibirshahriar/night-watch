
import express, { Request, Response, NextFunction } from "express";
import { z } from "zod";
import { compileRule } from "./englishCompiler";
import { evaluateRules, CompiledRule } from "./ruleEngine";

const app = express();
app.use(express.json());

const PORT = process.env.PORT || 3000;

const eventTypes = [
  "SESSION_START", "SESSION_END", "LOGIN", "SIM_SWAP",
  "DEVICE_CHANGE", "PASSWORD_RESET", "BENEFICIARY_ADD",
  "TRANSFER", "MFS_CASHOUT", "CARD_TXN", "BILL_PAY",
  "SALARY_CREDIT", "REMITTANCE_IN", "ANALYST_VERDICT",
  "RULES_UPDATE"
] as const;

const eventSchema = z.object({
  session_id: z.string().min(1),
  seq: z.number().int().positive(),
  type: z.enum(eventTypes),
  ts: z.string().datetime({ offset: true }),
  received_at: z.string().datetime({ offset: true })
}).passthrough();

type Decision = "APPROVE" | "HOLD" | "DECLINE";

type Account = {
  account_id: string;
  customer_id: string;
  balance: number;
  frozen: boolean;
};

type Hold = {
  account_id: string;
  amount: number;
  counterparty_account_id?: string;
  event_type: string;
  open: boolean;
};

type StoredResponse = {
  payload: string;
  response: any;
  status: number;
};


type PendingEvent = {
  event: any;
  payload: string;
  waiters: Array<{
    res: Response;
    next: NextFunction;
  }>;
  run: () => void;
};

type Session = {
  accounts: Map<string, Account>;
  responses: Map<number, StoredResponse>;
  holds: Map<number, Hold>;

  rules: CompiledRule[];
  history: any[];

  defaultDecision: Decision;
  defaultReason: string;

  holdCapacityPerHour: number;
  holdCounts: Map<string, number>;

  confirmedFraudPayees: Set<string>;
  verdictedSeqs: Set<number>;

  // Sequence management
  nextExpectedSeq: number;
  pendingEvents: Map<number, PendingEvent>;
  gapTimer: ReturnType<typeof setTimeout> | null;
  processing: boolean;
  gapTimeoutMs: number;
};


const sessions = new Map<string, Session>();

const moneyInTypes = [
  "SALARY_CREDIT",
  "REMITTANCE_IN"
];

const moneyOutTypes = [
  "TRANSFER",
  "MFS_CASHOUT",
  "CARD_TXN",
  "BILL_PAY"
];

function ackResponse() {
  return {
    decision: "ACK",
    reason_codes: ["NONE"],
    matched_rules: [],
    actions: []
  };
}

function saveResponse(
  session: Session,
  seq: number,
  payload: string,
  response: any,
  status = 200
) {
  session.responses.set(seq, {
    payload,
    response,
    status
  });
}

function getCustomerId(event: any): string | undefined {
  return event.customer?.id;
}

function flattenObject(
  obj: any,
  prefix = "",
  result: Record<string, any> = {}
): Record<string, any> {
  if (!obj || typeof obj !== "object" || Array.isArray(obj)) {
    return result;
  }

  for (const [key, value] of Object.entries(obj)) {
    const path = prefix ? `${prefix}.${key}` : key;

    if (
      value !== null &&
      typeof value === "object" &&
      !Array.isArray(value)
    ) {
      flattenObject(value, path, result);
    } else {
      result[path] = value;
    }
  }

  return result;
}

function collectFacts(
  rules: CompiledRule[]
): Set<string> {
  const result = new Set<string>();

  function visit(condition: any) {
    if (!condition) return;

    if (condition.fact) {
      result.add(condition.fact);
      return;
    }

    if (condition.all) {
      condition.all.forEach(visit);
    }

    if (condition.any) {
      condition.any.forEach(visit);
    }

    if (condition.not) {
      visit(condition.not);
    }
  }

  for (const rule of rules) {
    if (rule.enabled) {
      visit(rule.when);
    }
  }

  return result;
}

function getHourKey(timestamp: string): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Dhaka",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    hourCycle: "h23"
  }).formatToParts(new Date(timestamp));

  const values: Record<string, string> = {};

  for (const part of parts) {
    values[part.type] = part.value;
  }

  return `${values.year}-${values.month}-${values.day}-${values.hour}`;
}

function calculateFacts(
  session: Session,
  event: any,
  account: Account
): Record<string, any> {
  const facts: Record<string, any> = {};

  // Current event fields: used internally by the rule engine.
  const eventFields = flattenObject(event, "event");

  Object.assign(facts, eventFields);

  const customerId = getCustomerId(event);
  const eventTime = new Date(event.ts).getTime();

  // Account balance before this money-out event.
  facts["account.balance"] = account.balance;

  // Counterparty facts.
  if (event.type === "TRANSFER") {
    facts["counterparty.is_new"] =
      event.counterparty?.first_seen === null;

    facts["counterparty.confirmed_fraud"] =
      session.confirmedFraudPayees.has(
        event.counterparty?.account_id
      );
  }

  // Earlier events only.
  const previousEvents = session.history;

  // Latest SIM swap of this customer.
  const simSwaps = previousEvents.filter((item) =>
    item.type === "SIM_SWAP" &&
    getCustomerId(item) === customerId
  );

  if (simSwaps.length > 0) {
    const latest = simSwaps.reduce((a, b) =>
      new Date(a.ts).getTime() > new Date(b.ts).getTime()
        ? a
        : b
    );

    facts["f.mins_since_sim_swap"] = Math.floor(
      (eventTime - new Date(latest.ts).getTime()) / 60000
    );
  }

  // Failed logins in the previous 45 minutes.
  const failedLogins = previousEvents.filter((item) => {
    if (
      item.type !== "LOGIN" ||
      getCustomerId(item) !== customerId ||
      item.success !== false
    ) {
      return false;
    }

    const time = new Date(item.ts).getTime();

    return (
      time >= eventTime - 45 * 60000 &&
      time <= eventTime
    );
  });

  facts["f.failed_logins_45m"] = failedLogins.length;

  // Earlier outgoing payments from this account in 10 minutes.
  const outgoingEvents = previousEvents.filter((item) => {
    if (
      !moneyOutTypes.includes(item.type) ||
      item.account_id !== event.account_id
    ) {
      return false;
    }

    const time = new Date(item.ts).getTime();

    return (
      time >= eventTime - 10 * 60000 &&
      time <= eventTime
    );
  });

  facts["f.out_count_10m"] = outgoingEvents.length;

  return facts;
}

function getResponseFacts(
  rules: CompiledRule[],
  allFacts: Record<string, any>
): Record<string, any> {
  const requiredFacts = collectFacts(rules);
  const responseFacts: Record<string, any> = {};

  for (const name of requiredFacts) {
    // event.* fields are used internally, not echoed in response.
    if (name.startsWith("event.")) {
      continue;
    }

    responseFacts[name] =
      allFacts[name] === undefined ? null : allFacts[name];
  }

  return responseFacts;
}

function compileRules(ruleset: any): CompiledRule[] {
  if (!Array.isArray(ruleset?.rules)) {
    throw new Error("Invalid ruleset");
  }

  return ruleset.rules.map((rule: any) =>
    compileRule(rule)
  );
}

function drainPending(session: Session) {
  if (session.processing) return;

  session.processing = true;

  try {
    while (session.pendingEvents.has(session.nextExpectedSeq)) {
      const pending = session.pendingEvents.get(session.nextExpectedSeq)!;

      session.pendingEvents.delete(session.nextExpectedSeq);

      pending.run();

      // 400 হলে sequence consume হবে না
      if (pending.waiters[0].res.statusCode === 400) {
        break;
      }

      session.nextExpectedSeq++;
    }
  } finally {
    session.processing = false;
  }

  if (session.pendingEvents.size > 0) {
    startGapTimer(session);
  } else if (session.gapTimer) {
    clearTimeout(session.gapTimer);
    session.gapTimer = null;
  }
}

function startGapTimer(session: Session) {
  if (session.gapTimer) return;

  session.gapTimer = setTimeout(() => {
    session.gapTimer = null;

    if (session.pendingEvents.size === 0) return;

    const smallestSeq = Math.min(...session.pendingEvents.keys());

    // Missing sequence-এর জন্য অপেক্ষা শেষ
    if (smallestSeq > session.nextExpectedSeq) {
      session.nextExpectedSeq = smallestSeq;
    }

    drainPending(session);
  }, session.gapTimeoutMs);
}

app.use("/decide", (req: Request, res: Response, next: NextFunction) => {
  const parsed = eventSchema.safeParse(req.body);

  if (!parsed.success) {
    return next();
  }

  const event = parsed.data;

  if (event.type === "SESSION_START") {
    return next();
  }

  const session = sessions.get(event.session_id);

  if (!session) {
    return next();
  }

  const seq = event.seq;
  const payload = JSON.stringify(event);

  // Already processed: existing route handles duplicate checking
  if (session.responses.has(seq)) {
    return next();
  }

  if (seq < session.nextExpectedSeq) {
    return res.status(409).json({
      error: "STALE_SEQ",
    });
  }

  // Future sequence: buffer it
  if (seq > session.nextExpectedSeq) {
    const existing = session.pendingEvents.get(seq);

    if (existing && existing.payload !== payload) {
      return res.status(409).json({
        error: "PAYLOAD_MISMATCH",
      });
    }

    if (existing) {
      existing.waiters.push({ res, next });
      existing.run = () => {
        for (const waiter of existing.waiters) {
          waiter.next();
        }
      };
    } else {
      const pending: PendingEvent = {
        event,
        payload,
        waiters: [{ res, next }],
        run: () => {
          for (const waiter of pending.waiters) {
            waiter.next();
          }
        },
      };

      session.pendingEvents.set(seq, pending);
    }

    startGapTimer(session);
    return;
  }

  // Expected sequence: process immediately
  next();

  if (res.statusCode !== 400) {
    session.nextExpectedSeq++;
  }

  drainPending(session);
});

app.get("/health", (_req, res) => {
  res.status(200).json({ status: "ok" });
});

app.post("/decide", (req: Request, res: Response) => {
  const parsed = eventSchema.safeParse(req.body);

  if (!parsed.success) {
    return res.status(400).json({
      error: "INVALID_FIELD"
    });
  }

  const event = parsed.data as any;
  const sessionId = event.session_id;
  const payload = JSON.stringify(event);

  // SESSION_START
  if (event.type === "SESSION_START") {
    const existing = sessions.get(sessionId);

    if (existing) {
      const previous = existing.responses.get(event.seq);

      if (previous) {
        if (previous.payload !== payload) {
          return res.status(409).json({
            error: "PAYLOAD_MISMATCH"
          });
        }

        return res.status(previous.status).json(previous.response);
      }

      return res.status(409).json({
        error: "STALE_SEQ"
      });
    }

    const config = event.config;

    if (
      !config ||
      !Array.isArray(config.accounts) ||
      !config.rules
    ) {
      return res.status(400).json({
        error: "MISSING_FIELD"
      });
    }

    const accounts = new Map<string, Account>();

    for (const item of config.accounts) {
      if (
        typeof item.account_id !== "string" ||
        typeof item.customer_id !== "string" ||
        !Number.isInteger(item.balance) ||
        item.balance < 0
      ) {
        return res.status(400).json({
          error: "INVALID_FIELD"
        });
      }

      accounts.set(item.account_id, {
        account_id: item.account_id,
        customer_id: item.customer_id,
        balance: item.balance,
        frozen: false
      });
    }

    const defaultDecision = config.rules.default?.decision;
    const defaultReason = config.rules.default?.reason;

    if (
      !["APPROVE", "HOLD", "DECLINE"].includes(defaultDecision) ||
      typeof defaultReason !== "string"
    ) {
      return res.status(400).json({
        error: "INVALID_FIELD"
      });
    }

    let compiledRules: CompiledRule[] = [];
    let compilationFailed = false;

    try {
      compiledRules = compileRules(config.rules);
    } catch {
      compilationFailed = true;
    }

   const session: Session = {
  accounts,
  responses: new Map(),
  holds: new Map(),

  rules: compiledRules,
  history: [],

  defaultDecision,
  defaultReason,

  holdCapacityPerHour:
    Number.isInteger(config.hold_capacity_per_hour)
      ? config.hold_capacity_per_hour
      : 0,

  holdCounts: new Map(),
  confirmedFraudPayees: new Set(),
verdictedSeqs: new Set(),

    // Sequence management
  nextExpectedSeq: 2,
  pendingEvents: new Map(),
  gapTimer: null,
  processing: false,
gapTimeoutMs: config.gap_timeout_ms ?? 1500
};

    sessions.set(sessionId, session);

    if (compilationFailed) {
      const response = {
        error: "COMPILATION_FAILED"
      };

      saveResponse(
        session,
        event.seq,
        payload,
        response,
        422
      );

      return res.status(422).json(response);
    }

    const response = ackResponse();

    saveResponse(
      session,
      event.seq,
      payload,
      response
    );

    return res.status(200).json(response);
  }

  const session = sessions.get(sessionId);

  if (!session) {
    return res.status(400).json({
      error: "UNKNOWN_SESSION"
    });
  }

  // Duplicate event handling.
  const previous = session.responses.get(event.seq);

  if (previous) {
    if (previous.payload !== payload) {
      return res.status(409).json({
        error: "PAYLOAD_MISMATCH"
      });
    }

    return res.status(previous.status).json(previous.response);
  }

  // RULES_UPDATE
  if (event.type === "RULES_UPDATE") {
    try {
      const newRules = compileRules(event.rules);

      session.rules = newRules;
session.defaultDecision = event.rules.default.decision;
session.defaultReason = event.rules.default.reason;

      const response = ackResponse();

      saveResponse(
        session,
        event.seq,
        payload,
        response
      );

      session.history.push(event);

      return res.status(200).json(response);
    } catch {
      const response = {
        error: "COMPILATION_FAILED"
      };

      saveResponse(
        session,
        event.seq,
        payload,
        response,
        422
      );

      session.history.push(event);

      return res.status(422).json(response);
    }
  }

  // ANALYST_VERDICT
  
  // ANALYST_VERDICT
  if (event.type === "ANALYST_VERDICT") {
    if (
      !Number.isInteger(event.ref_seq) ||
      !["FRAUD", "LEGIT"].includes(event.verdict)
    ) {
      return res.status(400).json({
        error: "INVALID_FIELD"
      });
    }

    // Repeated verdict: no additional effect
    if (!session.verdictedSeqs.has(event.ref_seq)) {
      session.verdictedSeqs.add(event.ref_seq);

      const hold = session.holds.get(event.ref_seq);

      const referencedEvent = session.history.find(
        (item: any) => item.seq === event.ref_seq
      );

      // FRAUD verdict on a transfer marks its payee
      if (
        event.verdict === "FRAUD" &&
        referencedEvent?.type === "TRANSFER"
      ) {
        const payeeId =
          referencedEvent.counterparty?.account_id ??
          hold?.counterparty_account_id;

        if (payeeId) {
          session.confirmedFraudPayees.add(payeeId);
        }
      }

      // Resolve an open HOLD only once
      if (hold && hold.open) {
        if (event.verdict === "FRAUD") {
          const sender = session.accounts.get(hold.account_id);

          if (sender) {
            sender.balance += hold.amount;
          }
        }

        if (event.verdict === "LEGIT") {
          if (
            hold.event_type === "TRANSFER" &&
            hold.counterparty_account_id
          ) {
            const receiver = session.accounts.get(
              hold.counterparty_account_id
            );

            if (receiver) {
              receiver.balance += hold.amount;
            }
          }
        }

        hold.open = false;
      }
    }

    const response = ackResponse();

    saveResponse(
      session,
      event.seq,
      payload,
      response
    );

    session.history.push(event);

    return res.status(200).json(response);
  }


  // Money event processing.
  const isMoneyIn = moneyInTypes.includes(event.type);
  const isMoneyOut = moneyOutTypes.includes(event.type);

  if (isMoneyIn || isMoneyOut) {
    if (
      typeof event.account_id !== "string" ||
      !Number.isInteger(event.amount) ||
      event.amount <= 0
    ) {
      return res.status(400).json({
        error: "INVALID_FIELD"
      });
    }

    const account = session.accounts.get(event.account_id);

    if (!account) {
      return res.status(400).json({
        error: "UNKNOWN_ACCOUNT"
      });
    }

    // Validate INTERNAL transfer receiver.
    let receivingAccount: Account | undefined;

    if (
      event.type === "TRANSFER" &&
      event.rail === "INTERNAL"
    ) {
      const receivingId = event.counterparty?.account_id;

      receivingAccount = session.accounts.get(receivingId);

      if (!receivingAccount) {
        return res.status(400).json({
          error: "UNKNOWN_ACCOUNT"
        });
      }
    }

    let decision: Decision;
    let reasonCodes: string[] = ["NONE"];
    let matchedRules: string[] = [];
    let explanation = "";
    let responseFacts: Record<string, any> = {};

    const actions: any[] = [];

    // Money coming in.
    if (isMoneyIn) {
      account.balance += event.amount;

      decision = "APPROVE";
      reasonCodes = ["NONE"];

      explanation = "Incoming money credited to the account.";
    }

    // Frozen account.
    else if (account.frozen) {
      decision = "DECLINE";
      reasonCodes = ["ACCOUNT_FROZEN"];

      explanation = "The account is frozen.";
    }

    // Insufficient available balance.
    else if (account.balance < event.amount) {
      decision = "DECLINE";
      reasonCodes = ["INSUFFICIENT_FUNDS"];

      explanation = "Insufficient available balance.";
    }

    // Rule engine.
    else {
      const allFacts = calculateFacts(
        session,
        event,
        account
      );

      const result = evaluateRules(
        session.rules,
        allFacts,
        session.defaultDecision,
        session.defaultReason
      );

      decision = result.decision;
      reasonCodes = result.reason_codes;
      matchedRules = result.matched_rules;

      responseFacts = getResponseFacts(
        session.rules,
        allFacts
      );

   
      // HOLD capacity per Dhaka clock hour.
      if (decision === "HOLD") {
        const hourKey = getHourKey(event.ts);
        const used = session.holdCounts.get(hourKey) || 0;

        if (used >= session.holdCapacityPerHour) {
          decision = "APPROVE";
          reasonCodes = ["HOLD_CAPACITY_EXCEEDED"];
        } else {
          session.holdCounts.set(hourKey, used + 1);
        }
      }

const factText = Object.entries(responseFacts)
  .map(([key, value]) => `${key}=${value}`)
  .join(", ");

explanation =
  `${decision}` +
  `${matchedRules.length ? ` by ${matchedRules.join(", ")}` : ""} ` +
  `(${reasonCodes.join(", ")}); facts: ${factText}.`;

      // Freeze only after final DECLINE.
      if (decision === "DECLINE" && result.freeze) {
        account.frozen = true;

        actions.push({
          type: "FREEZE",
          account_id: account.account_id
        });
      }

      // Apply money effect.
      if (decision === "APPROVE") {
        account.balance -= event.amount;

        if (receivingAccount) {
          receivingAccount.balance += event.amount;
        }
      }

      if (decision === "HOLD") {
        // Reservation reduces available balance.
        account.balance -= event.amount;

        session.holds.set(event.seq, {
          account_id: event.account_id,
          amount: event.amount,
          counterparty_account_id:
            event.type === "TRANSFER"
              ? event.counterparty?.account_id
              : undefined,
          event_type: event.type,
          open: true
        });
      }

      // DECLINE does not change balance.
    }

    const response = {
      decision,
      reason_codes: reasonCodes,
      matched_rules: matchedRules,
      actions,
      balance_after: account.balance,
      facts: responseFacts,
      explanation
    };

    saveResponse(
      session,
      event.seq,
      payload,
      response
    );

    session.history.push(event);

    return res.status(200).json(response);
  }

  // Other non-money events.
  const response = ackResponse();

  saveResponse(
    session,
    event.seq,
    payload,
    response
  );

  session.history.push(event);

  return res.status(200).json(response);
});

// Invalid JSON handler.
app.use((
  err: any,
  _req: Request,
  res: Response,
  _next: NextFunction
) => {
  if (err instanceof SyntaxError) {
    return res.status(400).json({
      error: "MALFORMED_JSON"
    });
  }

  return res.status(500).json({
    error: "INTERNAL_ERROR"
  });
});

app.listen(Number(PORT), "0.0.0.0", () => {
  console.log(`Night Watch API running on port ${PORT}`);
});
