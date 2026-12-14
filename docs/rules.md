# RuleDetective

Think of a secret rule that turns one integer into another. Give RuleDetective a few examples and see which question would reveal the most about your rule. It runs offline in your browser.

## Try the five-rule puzzle

Leave the starting examples in place and select **Five-rule demo**. Five different rules all return the input for 1 through 5. The first input that splits them five ways is **12**.

| Rule | Result for 12 |
| --- | ---: |
| Return the input | 12 |
| First digit | 1 |
| Last digit | 2 |
| Digit sum | 3 |
| Remainder after dividing by 6 | 0 |

Choose **3** to preview how many rules would remain. Press **Add pair** to record your answer. Only digit sum survives.

Now switch to **All 535 rules**. Those same examples also fit the remainder after dividing by 9 and the digital root, which sums digits repeatedly until one digit remains. Try **99** to tell them apart. Digit sum gives 18, the remainder gives 0 and the digital root gives 9.

## Use your own examples

- **Clear** removes the examples. **Reset** restores the starting five and the full library.
- Enter one pair per line, such as `7 = 49`, `7 → 49` or `7,49`. Edit or delete lines directly. Identical pairs count once. Conflicting results for one input are flagged.
- Use integers from 0 through 999 for the input. Results may be negative and must be within ±9,007,199,254,740,991.
- Change **Input x** to check any prediction. A count such as **×4** means four matching rules predict that result. You can type an answer even if no rule predicts it.
- **Export JSON** saves your examples, the chosen library, the recommendation, and every matching rule with its prediction at the current input. The export includes all pages of the table.

## How it chooses the next question

For each untested input, RuleDetective groups matching rules by predicted result. A group containing a fraction *p* of the matches contributes *−p log₂ p* bits. The sum is the expected information gained from the answer, assuming each distinct matching rule is equally likely. Two equally sized groups give one bit. Ties go to the smallest untested input.

The full library starts with 35 rules fitting the five examples. Asking about 47 splits them into 22 groups for about 4.23 bits of expected information. The table puts simpler rules first, using a fixed complexity score. That order has no effect on the recommendation.

## What it can infer

The library includes decimal digit operations, binary ones count, integer square root, triangular numbers and generated formula families. The families cover `ax + b` with both coefficients from −9 through 9, squares and cubes shifted by −9 through 9, and remainders or rounded quotients for divisors 2 through 32. Quotients can round down, up or to nearest with ties rounded up.

Two formulas count once if their results agree at every integer from 0 through 999. For instance, last digit and remainder after dividing by 10 share a row. No claim is made about equivalence outside that range.

Matching is exact. A single match identifies a candidate within the current library. Other formulas can still explain your examples. If no rule fits, check the inputs or try a different puzzle.
