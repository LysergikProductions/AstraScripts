# Coincidence

A rare outcome can become ordinary when you have many chances to see it. Pick a model, edit the inputs and move the slider. The dashed line shows the chance for one preselected target. The curve shows the chance of finding a match anywhere in the experiment as its size increases. The dot marks your selection. Reset example restores the current model's starting values.

| Model | Preselected target | Whole experiment |
| --- | --- | --- |
| Independent trials | One trial with a one-in-a-million chance | At least one hit in a million trials, about 63.21% |
| Streaks | Ten heads starting at a chosen toss of a fair coin, about 0.098% | Ten or more consecutive heads somewhere in 1,000 tosses, about 38.54% |
| Birthdays | A particular pair shares a birthday, about 0.27% | Some pair among 23 people shares a birthday, about 50.73% |

Try comparing ten heads in any order with a streak of ten heads. Use the same number of tosses and chance of heads in the first two models.

## Computation

- **Independent trials** uses the binomial distribution with the same probability `p` on each trial. For at least one hit it evaluates `1 − (1 − p)^n` with `log1p` and `expm1`. For at least `k` hits it sums the smaller side of the distribution starting near the threshold. The comparison is the probability `p^k` that all of `k` positions chosen beforehand succeed, with other positions unconstrained. The expected count `n × p` can exceed one.
- **Streaks** assumes independent tosses with constant probability of heads. The program tracks the probability of each possible trailing run length on paths that have yet to reach the target. A head extends a run, a tail resets it, and reaching the target records a hit exactly once. This accounts for overlapping windows. Only heads qualify. Choosing to count either heads or tails after the fact would require a different calculation.
- **Birthdays** assumes independent dates, each equally likely. With `n` people and `m` possible dates, the chance of no match is the product of `1 − i/m` for `i` from zero to `n − 1`. Products are evaluated via sums of logarithms. More people than dates guarantees a match. Real birthdays have seasonality and leap days.

All three calculations are deterministic. Results use double precision. Extreme percentages use bounds to distinguish rounding from mathematical certainty. The chart connects sampled integer experiment sizes. The marker and headline use the exact chosen size.

## Scope

The independent model accepts 1 to 1,000,000,000 trials and a threshold of 1 to 100. Streaks accepts 1 to 50,000 tosses and a target length of 1 to 64. Birthdays accepts 2 to 1,000,000 people and 1 to 1,000,000 possible dates. Probabilities are entered as percentages.

The model covers only the opportunities you specify. Discovering an interesting pattern in an existing dataset leaves open how many other patterns you would have counted as interesting. To test that specific pattern, define the event and the sample size in advance and gather fresh data.

All computation runs locally. The tool sends and stores no trial data. Run the checks from the repository root with `node --test tests/odds.test.js`.
