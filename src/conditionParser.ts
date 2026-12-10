
import { Condition } from "./ruleEngine";

/**
 * Split text by a separator, but never split inside double quotes.
 */
export function splitOutsideQuotes(
  text: string,
  separator: string
): string[] {
  const parts: string[] = [];
  let current = "";
  let insideQuotes = false;

  for (let i = 0; i < text.length; i++) {
    const char = text[i];

    if (char === '"' && (i === 0 || text[i - 1] !== "\\")) {
      insideQuotes = !insideQuotes;
      current += char;
      continue;
    }

    if (!insideQuotes && text.startsWith(separator, i)) {
      parts.push(current.trim());
      current = "";
      i += separator.length - 1;
      continue;
    }

    current += char;
  }

  if (insideQuotes) {
    throw new Error("Unclosed quoted value");
  }

  parts.push(current.trim());
  return parts;
}

/**
 * Normalize syntax without changing quoted values.
 */
export function normalizeRuleText(text: string): string {
  let result = "";
  let insideQuotes = false;
  let pendingSpace = false;

  for (let i = 0; i < text.length; i++) {
    const char = text[i];

    if (char === '"' && (i === 0 || text[i - 1] !== "\\")) {
      if (pendingSpace && result.length > 0) {
        result += " ";
        pendingSpace = false;
      }

      insideQuotes = !insideQuotes;
      result += char;
      continue;
    }

    if (insideQuotes) {
      result += char;
      continue;
    }

    if (/\s/.test(char)) {
      pendingSpace = true;
      continue;
    }

    if (pendingSpace && result.length > 0) {
      result += " ";
      pendingSpace = false;
    }

    result += char.toLowerCase();
  }

  if (insideQuotes) {
    throw new Error("Unclosed quoted value");
  }

  return result.trim();
}

export function makeGroup(
  type: "all" | "any",
  conditions: Condition[]
): Condition {
  return type === "all"
    ? { all: conditions }
    : { any: conditions };
}

/**
 * Detect explicitly spoken NOT condition.
 */
export function parseNotCondition(
  text: string
): { not: string } | null {
  const normalized = normalizeRuleText(text);
  const prefix = "it is not the case that ";

  if (!normalized.startsWith(prefix)) {
    return null;
  }

  const inner = normalized.slice(prefix.length).trim();

  if (!inner) {
    throw new Error("Missing condition after NOT");
  }

  return { not: inner };
}

/**
 * Parse empty condition groups.
 */
export function parseEmptyGroup(
  text: string
): Condition | null {
  const normalized = normalizeRuleText(text);

  if (
    normalized ===
    "all of an empty list of conditions are met, which is always true"
  ) {
    return { all: [] };
  }

  if (
    normalized ===
    "one of an empty list of conditions, which is never true"
  ) {
    return { any: [] };
  }

  return null;
}

export type GroupHeader = {
  type: "all" | "any";
  body: string;
};

/**
 * Detect spoken group types.
 */
export function detectGroupHeader(
  text: string
): GroupHeader | null {
  const normalized = normalizeRuleText(text);

  const patterns: {
    prefix: string;
    type: "all" | "any";
  }[] = [
    { prefix: "both ", type: "all" },
    { prefix: "either ", type: "any" },
    { prefix: "all of these:", type: "all" },
    { prefix: "any one of these:", type: "any" },
  ];

  for (const item of patterns) {
    if (normalized.startsWith(item.prefix)) {
      const body = normalized.slice(item.prefix.length).trim();

      if (!body) {
        throw new Error("Empty condition group");
      }

      return { type: item.type, body };
    }
  }

  // Supports both number words and digits.
  const numbered = normalized.match(
    /^when (one|two|three|four|five|\d+) things come together:\s*(.*)$/
  );

  if (numbered) {
    const body = numbered[2].trim();

    if (!body) {
      throw new Error("Empty numbered condition group");
    }

    return { type: "all", body };
  }

  return null;
}

/**
 * Split a group only at its top-level separator.
 * Parentheses and quoted text are protected.
 */
export function splitTopLevelGroup(
  text: string,
  separator: " and " | " or "
): string[] {
  const parts: string[] = [];

  let current = "";
  let insideQuotes = false;
  let depth = 0;

  for (let i = 0; i < text.length; i++) {
    const char = text[i];

    if (char === '"' && (i === 0 || text[i - 1] !== "\\")) {
      insideQuotes = !insideQuotes;
      current += char;
      continue;
    }

    if (!insideQuotes) {
      if (char === "(") depth++;
      if (char === ")") depth--;

      if (depth < 0) {
        throw new Error("Unexpected closing parenthesis");
      }

      if (
        depth === 0 &&
        text.startsWith(separator, i)
      ) {
        parts.push(current.trim());
        current = "";
        i += separator.length - 1;
        continue;
      }
    }

    current += char;
  }

  if (insideQuotes || depth !== 0) {
    throw new Error("Unbalanced quotes or parentheses");
  }

  parts.push(current.trim());

  if (parts.some((part) => part.length === 0)) {
    throw new Error("Empty condition in group");
  }

  return parts;
}

/**
 * Check whether parentheses wrap the entire expression.
 */
function hasOuterParentheses(text: string): boolean {
  if (!text.startsWith("(") || !text.endsWith(")")) {
    return false;
  }

  let depth = 0;
  let insideQuotes = false;

  for (let i = 0; i < text.length; i++) {
    const char = text[i];

    if (char === '"' && (i === 0 || text[i - 1] !== "\\")) {
      insideQuotes = !insideQuotes;
      continue;
    }

    if (insideQuotes) continue;

    if (char === "(") depth++;
    if (char === ")") depth--;

    if (depth === 0 && i < text.length - 1) {
      return false;
    }
  }

  return depth === 0 && !insideQuotes;
}

/**
 * Recursively parse nested condition trees.
 */
export function parseConditionTree(
  text: string,
  parseLeaf: (text: string) => Condition
): Condition {
  const normalized = normalizeRuleText(text);

  if (!normalized) {
    throw new Error("Empty condition");
  }

  // Empty groups.
  const empty = parseEmptyGroup(normalized);
  if (empty) return empty;

  // Remove only fully wrapping parentheses.
  if (hasOuterParentheses(normalized)) {
    return parseConditionTree(
      normalized.slice(1, -1).trim(),
      parseLeaf
    );
  }

  // NOT condition.
  const notCondition = parseNotCondition(normalized);

  if (notCondition) {
    return {
      not: parseConditionTree(notCondition.not, parseLeaf),
    };
  }

  // Explicit all/any group.
  const group = detectGroupHeader(normalized);

  if (group) {
    const separator = group.type === "all" ? " and " : " or ";

    const parts = splitTopLevelGroup(
      group.body,
      separator
    );

    return makeGroup(
      group.type,
      parts.map((part) =>
        parseConditionTree(part, parseLeaf)
      )
    );
  }

  // Fallback for ordinary top-level AND expressions.
  const andParts = splitTopLevelGroup(normalized, " and ");

  if (andParts.length > 1) {
    return makeGroup(
      "all",
      andParts.map((part) =>
        parseConditionTree(part, parseLeaf)
      )
    );
  }

  // Leaf condition.
  return parseLeaf(normalized);
}

/**
 * Parse individual leaf conditions.
 */
export function parseLeafCondition(text: string): Condition {
  const t = normalizeRuleText(text);
  let m: RegExpMatchArray | null;

  // Amount >=
  m = t.match(
    /^the amount is (?:at least )?(\d+) taka(?: or more)?$/
  );

  if (m) {
    return {
      fact: "event.amount",
      op: "gte",
      value: Number(m[1]),
    };
  }

  // Amount <=
  m = t.match(
    /^the amount is (\d+) taka or less$/
  );

  if (m) {
    return {
      fact: "event.amount",
      op: "lte",
      value: Number(m[1]),
    };
  }

  // Balance <=
  m = t.match(
    /^(?:the )?account balance is (\d+) taka or less$/
  );

  if (m) {
    return {
      fact: "account.balance",
      op: "lte",
      value: Number(m[1]),
    };
  }

  // New payee
  if (
    t.includes("payee they have never paid before") ||
    t.includes("payee this customer has never paid before") ||
    t === "the payee is new" ||
    t === "payee is new" ||
    t.includes(
      "it's a transfer to a payee this customer has never paid before"
    )
  ) {
    return {
      fact: "counterparty.is_new",
      op: "eq",
      value: true,
    };
  }

  // Confirmed fraudster
  if (
    t.includes("payee is a confirmed fraudster") ||
    t.includes("payee has been confirmed as a fraudster") ||
    t.includes("counterparty is a confirmed fraudster")
  ) {
    return {
      fact: "counterparty.confirmed_fraud",
      op: "eq",
      value: true,
    };
  }

  // SIM swap
  m = t.match(
    /^(?:the customer's )?(?:latest )?sim(?: was swapped| swap was) (\d+) minutes? ago or less$/
  );

  if (m) {
    return {
      fact: "f.mins_since_sim_swap",
      op: "lte",
      value: Number(m[1]),
    };
  }

  // Outgoing payments
  m = t.match(
    /^this account already made at least (\d+) outgoing payments? .*? in the (\d+) minutes? before this one$/
  );

  if (!m) {
    m = t.match(
      /^(\d+) or more outgoing payments? .*? in the (\d+) minutes? before this one$/
    );
  }

  if (m) {
    return {
      fact: `f.out_count_${m[2]}m`,
      op: "gte",
      value: Number(m[1]),
    };
  }

  // Failed logins
  m = t.match(
    /^(?:the customer has )?failed to log in (\d+) or more times in the (\d+) minutes? before this event$/
  );

  if (m) {
    return {
      fact: `f.failed_logins_${m[2]}m`,
      op: "gte",
      value: Number(m[1]),
    };
  }

  throw new Error(`Unsupported condition: ${text}`);
}
