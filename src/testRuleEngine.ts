import { compileRule } from "./englishCompiler";
import { evaluateRules } from "./ruleEngine";

const rule1 = {
  id: "R-ATO-02",
  priority: 10,
  enabled: true,
  text: "If the customer's SIM was swapped 60 minutes ago or less, and it's a transfer to a payee they have never paid before, and on top of both of those either the amount is 50000 Taka or more or the account has already sent 1 or more outgoing payments (transfers, MFS cash-outs, card payments or bill payments) in the 10 minutes before this one, then decline it as an account takeover, freeze the account, and don't check any further rules."
};

const rule2 = {
  id: "R-ATO-03",
  priority: 20,
  enabled: true,
  text: "If the customer has failed to log in 2 or more times in the 45 minutes before this event, and their SIM was swapped 60 minutes ago or less, hold it for the analysts as an account takeover, and keep checking the rest."
};

const rules = [
  compileRule(rule1),
  compileRule(rule2)
];

const facts = {
  "f.mins_since_sim_swap": 15,
  "counterparty.is_new": true,
  "event.amount": 15000,
  "f.out_count_10m": 0,
  "f.failed_logins_45m": 2
};

const result = evaluateRules(
  rules,
  facts,
  "APPROVE",
  "NO_RULE_MATCH"
);

console.log(JSON.stringify(result, null, 2));