
import { compileRule } from "./englishCompiler";

const rules = [
  {
    id: "R-ATO-02",
    priority: 10,
    enabled: true,
    text: "Decline it as an account takeover and freeze the account when three things come together: the customer's latest SIM swap was 60 minutes ago or less, it's a transfer to a payee this customer has never paid before, and either the amount is at least 50000 Taka or this account already made at least 1 outgoing payment (a transfer, MFS cash-out, card payment or bill payment) in the 10 minutes before this one. Once that matches, don't check any further rules."
  },
  {
    id: "R-ATO-03",
    priority: 20,
    enabled: true,
    text: "If the customer has failed to log in 2 or more times in the 45 minutes before this event, and their SIM was swapped 60 minutes ago or less, hold it for the analysts as an account takeover, and keep checking the rest."
  }
];

for (const rule of rules) {
  try {
    console.log(
  rule.id,
  JSON.stringify(compileRule(rule), null, 2)
);
  } catch (error) {
    console.log("FAILED:", rule.id, error);
  }
}
