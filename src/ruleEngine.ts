
export type Decision = "APPROVE" | "HOLD" | "DECLINE";

export type Condition =
  | {
      fact: string;
      op: string;
      value?: any;
    }
  | { all: Condition[] }
  | { any: Condition[] }
  | { not: Condition };

export type CompiledRule = {
  id: string;
  priority: number;
  enabled: boolean;
  when: Condition;
  then: {
    decision: Decision;
    reason: string;
    freeze?: boolean;
  };
  stop: boolean;
};

function getValue(facts: Record<string, any>, key: string) {
  return facts[key] ?? null;
}

function compare(
  fact: any,
  op: string,
  value: any
): boolean {
  if (op === "is_missing") {
    return fact === null || fact === undefined;
  }

  if (fact === null || fact === undefined) {
    return false;
  }

  switch (op) {
    case "eq":
      return typeof fact === typeof value && fact === value;

    case "neq":
      return typeof fact === typeof value && fact !== value;

    case "gt":
      return typeof fact === "number" &&
        typeof value === "number" && fact > value;

    case "gte":
      return typeof fact === "number" &&
        typeof value === "number" && fact >= value;

    case "lt":
      return typeof fact === "number" &&
        typeof value === "number" && fact < value;

    case "lte":
      return typeof fact === "number" &&
        typeof value === "number" && fact <= value;

    case "in":
      return Array.isArray(value) &&
        value.some(v => typeof v === typeof fact && v === fact);

    case "not_in":
      return Array.isArray(value) &&
        !value.some(v => typeof v === typeof fact && v === fact);

    case "contains_any":
      return typeof fact === "string" &&
        Array.isArray(value) &&
        value.some(v =>
          typeof v === "string" &&
          fact.normalize("NFC").toLowerCase().includes(
            v.normalize("NFC").toLowerCase()
          )
        );

    default:
      return false;
  }
}

export function evaluateCondition(
  condition: Condition,
  facts: Record<string, any>
): boolean {

  if ("all" in condition) {
    return condition.all.every(item =>
      evaluateCondition(item, facts)
    );
  }

  if ("any" in condition) {
    return condition.any.some(item =>
      evaluateCondition(item, facts)
    );
  }

  if ("not" in condition) {
    return !evaluateCondition(condition.not, facts);
  }

  return compare(
    getValue(facts, condition.fact),
    condition.op,
    condition.value
  );
}

export function evaluateRules(
  rules: CompiledRule[],
  facts: Record<string, any>,
  defaultDecision: Decision,
  defaultReason: string
) {
  const matchedRules: string[] = [];
  const reasonCodes: string[] = [];

  let decision = defaultDecision;
  let freeze = false;

  const sortedRules = [...rules]
    .filter(rule => rule.enabled)
    .sort((a, b) =>
      a.priority - b.priority ||
      (a.id < b.id ? -1 : a.id > b.id ? 1 : 0)
    );

  for (const rule of sortedRules) {
    if (!evaluateCondition(rule.when, facts)) {
      continue;
    }

    matchedRules.push(rule.id);
    decision = rule.then.decision;
    reasonCodes.push(rule.then.reason);

    if (decision === "DECLINE" && rule.then.freeze) {
      freeze = true;
    }

    if (rule.stop) {
      break;
    }
  }

  return {
    decision,
    reason_codes: matchedRules.length
      ? reasonCodes
      : [defaultReason],
    matched_rules: matchedRules,
    freeze
  };
}
