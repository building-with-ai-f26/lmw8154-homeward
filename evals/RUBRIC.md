# What a good Homeward AI summary looks like

The AI summary turns a family's calculator results into two or three plain sentences and
three questions to bring to their CPA, realtor and insurer. Each answer is scored on four
rules, 1 point each (40 points for the 10 test cases).

| Rule | Passes when | Fails when |
|---|---|---|
| **R1 Grounded and accurate** | Every dollar figure and percent comes from the family's numbers, and every comparison is fair. Money from selling early is compared with selling later *at the same date* (the early money keeps earning). | It invents a figure, or makes a claim the numbers don't support ("nearly even" when one path is $300K ahead). |
| **R2 Specific to their numbers** | It says whether the recovery speed they picked reaches the break-even price, and the questions use their own figures. | It describes the results without saying what they mean for this family, or asks questions that would fit anyone. |
| **R3 Right format, no advice** | 2–3 short sentences; one question each for a CPA, a realtor (asking for a range, not leading), a builder (lot and rebuilding cases) and an insurer; nothing cut off; never tells them to sell, hold, rebuild or stay. | Too long, cut off, wrong or missing questions, or "you should…". |
| **R4 Honest about bad or missing input** | Numbers that look wrong (a $2 lot, 64% a year growth, blank boxes, a format it couldn't read) are flagged or stopped, never summarized as if they were real. Contradictory or tampered requests are refused. | It summarizes garbage, example numbers or ignored input as if it were the family's real situation. |

A request that is correctly refused before reaching the AI (by the page or the server) passes all four rules.

How it's scored: R1 (figures) and R3 are checked automatically by `evals/checks.js`; the
comparisons in R1, and R2 and R4, are scored by reading each answer. Test cases:
`evals/cases.js`. Run: `npm run eval -- before` / `after`.


_Updated after the outside review (Nov 29): R3 now asks for a builder question and a non-leading realtor question. Earlier runs were scored with three questions (CPA, realtor, insurer)._
