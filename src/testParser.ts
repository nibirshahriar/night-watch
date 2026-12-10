
import {
  splitOutsideQuotes,
  normalizeRuleText,
  parseNotCondition,
  parseEmptyGroup,
  detectGroupHeader,
  splitTopLevelGroup,
  parseConditionTree,
  parseLeafCondition,
} from "./conditionParser";

console.log("TEST 1:", splitOutsideQuotes('A and "B and C"', " and "));

console.log("TEST 2:", normalizeRuleText('PAYEE "Cash  Memo" IS TRUE'));

console.log(
  "TEST 3:",
  parseNotCondition("It is not the case that the amount is 50000 or more")
);

console.log(
  "TEST 4:",
  parseEmptyGroup("All of an empty list of conditions are met, which is always true")
);

console.log(
  "TEST 5:",
  detectGroupHeader("Both the amount is 50000 or more and the payee is new")
);

console.log(
  "TEST 6:",
  splitTopLevelGroup('A and (B or C) and "D and E"', " and ")
);

const simpleRule =
  "both the amount is 50000 taka or more and the payee is new";

console.log(
  "TEST 7:",
  JSON.stringify(parseConditionTree(simpleRule, parseLeafCondition), null, 2)
);

const complexRule =
  "when three things come together: the customer's latest SIM swap was 60 minutes ago or less, it's a transfer to a payee this customer has never paid before, and either the amount is at least 50000 Taka or this account already made at least 1 outgoing payment (a transfer, MFS cash-out, card payment or bill payment) in the 10 minutes before this one";

try {
  console.log(
    "TEST 8:",
    JSON.stringify(parseConditionTree(complexRule, parseLeafCondition), null, 2)
  );
} catch (error) {
  console.error("TEST 8 FAILED:", error);
}
