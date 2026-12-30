---
id: T06
epic: E20
title: Ship more default masking rules, in groups
status: completed
issue: 137
branch: feature/137/default-masking-rules
pr: 11
---
## Goal
A new user is protected from the start: the values that Turkish and international customer, offer, mail and engineering texts usually contain are masked without writing a pattern.

## Acceptance criteria
- E20-C26: The default rules cover personal, finance, business, message and engineering values. For every rule a test shows texts it masks and similar texts it leaves alone, also with Turkish capital letters ("TEKLİF NO").
- E20-C27: Turkish number plates are masked in every official form (one letter with 4 or 5 digits, two with 3 or 4, three with 2 or 3; joined, with spaces or with hyphens; province 01 to 81), and quantities such as "16 GB 3200" or "10 TL 500" are not.
- E20-C28: Amounts in TL, USD, EUR, GBP and AED are found with the sign, the code or the word, before or after the number.
- E20-C29: A pattern can name the part to mask with `(?<value>…)`; the text around it stays.
- E20-C30: Somebody with saved rules gets the new default rules once. Own, changed and switched rules stay as they are, a deleted default does not come back, and a list that was emptied stays empty.
- E20-C31: The rule list is shown in groups, and rules the user added are in "My rules" at the top.

## Out of scope
- Checksums (TCKN, IBAN, cards), names and addresses without a word that announces them, company names.

## Notes
- Off by default, because they hit normal text or hide what the model needs: amounts, names in greetings, IPv6, MAC, connection user name, UUID, ticket number, coordinates, and the example rule for customer and project names.
- No lookbehind: the app supports macOS 12, whose web view may not know it. `(?<value>…)` does that work.
- The order in `src/lifecycle/default-rules.ts` is the order in which the rules run; the group only decides where a rule is shown.
- The saved rule format does not change. `maskingRulesKnown` remembers which defaults a saved list has already seen.
