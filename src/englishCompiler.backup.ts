
import {
  Condition,
  CompiledRule
} from "./ruleEngine";

type RuleInput = {
  id: string;
  priority: number;
  enabled: boolean;
  text: string;
};

function extractNumber(
  text: string,
  pattern: RegExp
): number | null {
  const match = text.match(pattern);
  return match ? Number(match[1]) : null;
}

export function compileRule(
  rule: RuleInput
): CompiledRule {
  const text = rule.text.toLowerCase();
  const conditions: Condition[] = [];

  // Recent SIM swap
  const simMinutes = extractNumber(
    text,
    /(?:latest )?sim(?: was swapped| swap was) (\d+) minutes? ago or less/
  );

  if (simMinutes !== null) {
    conditions.push({
      fact: "f.mins_since_sim_swap",
      op: "lte",
      value: simMinutes
    });
  }

  // New payee
  if (
    text.includes("payee they have never paid before") ||
    text.includes("payee this customer has never paid before")
  ) {
    conditions.push({
      fact: "counterparty.is_new",
      op: "eq",
      value: true
    });
  }

  // Amount threshold
  const amount = extractNumber(
    text,
    /amount is (?:at least )?(\d+) taka(?: or more)?/
  );

  // Outgoing payment count
  const outgoingMatch =
    text.match(
      /(\d+) or more outgoing payments? .*? in the (\d+) minutes? before this one/
    ) ||
    text.match(
      /at least (\d+) outgoing payments? .*? in the (\d+) minutes? before this one/
    );

  const amountCondition: Condition | null =
    amount !== null
      ? {
          fact: "event.amount",
          op: "gte",
          value: amount
        }
      : null;

  const outgoingCondition: Condition | null =
    outgoingMatch
      ? {
          fact: `f.out_count_${outgoingMatch[2]}m`,
          op: "gte",
          value: Number(outgoingMatch[1])
        }
      : null;

  // Amount OR outgoing payment count
  if (amountCondition && outgoingCondition) {
    conditions.push({
      any: [
        amountCondition,
        outgoingCondition
      ]
    });
  } else if (amountCondition) {
    conditions.push(amountCondition);
  } else if (outgoingCondition) {
    conditions.push(outgoingCondition);
  }

  // Confirmed fraud payee
  if (
    text.includes("payee is a confirmed fraudster") ||
    text.includes("payee has been confirmed as a fraudster") ||
    text.includes("counterparty is a confirmed fraudster")
  ) {
    conditions.push({
      fact: "counterparty.confirmed_fraud",
      op: "eq",
      value: true
    });
  }

  // Failed login count
  const failedLoginMatch = text.match(
    /failed to log in (\d+) or more times in the (\d+) minutes? before this event/
  );

  if (failedLoginMatch) {
    conditions.push({
      fact: `f.failed_logins_${failedLoginMatch[2]}m`,
      op: "gte",
      value: Number(failedLoginMatch[1])
    });
  }

  // Reject unsupported or incomplete conditions
  if (conditions.length === 0) {
    throw new Error("Unsupported rule condition");
  }

  const when: Condition =
    conditions.length === 1
      ? conditions[0]
      : { all: conditions };

  // Decision
  let decision: "APPROVE" | "HOLD" | "DECLINE";

  if (text.includes("decline it")) {
    decision = "DECLINE";
  } else if (text.includes("hold it")) {
    decision = "HOLD";
  } else if (text.includes("approve it")) {
    decision = "APPROVE";
  } else {
    throw new Error("Unsupported rule decision");
  }

  // Reason
  let reason = "NONE";

  if (text.includes("account takeover")) {
    reason = "ACCOUNT_TAKEOVER";
  } else if (text.includes("mule activity")) {
    reason = "MULE_ACTIVITY";
  } else if (text.includes("social engineering scam")) {
    reason = "SOCIAL_ENGINEERING_SCAM";
  } else if (text.includes("card testing")) {
    reason = "CARD_TESTING";
  } else if (text.includes("dormant reactivation")) {
    reason = "DORMANT_REACTIVATION";
  }

  // Freeze and stop
  const freeze =
    decision === "DECLINE" &&
    text.includes("freeze the account");

  const stop = text.includes(
    "don't check any further rules"
  );

  return {
    id: rule.id,
    priority: rule.priority,
    enabled: rule.enabled,
    when,
    then: {
      decision,
      reason,
      freeze
    },
    stop
  };
}
