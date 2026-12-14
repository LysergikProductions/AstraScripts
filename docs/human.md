# HumanRandom

Can a predictor guess which arrow you will press next? Choose a round length, then use the left and right arrow keys or tap the buttons. The program commits to a guess before each choice, scores that guess and only then learns from your choice.

## Three rounds to try

1. Alternate left and right for 50 choices. Both sides occur equally often. Watch how quickly the predictor catches on.
2. Start a new round. Make the next 50 choices as unpredictable as you can. Look at the switching rate and the last 20 guesses.
3. Toss a coin 50 times and enter heads as right and tails as left. Choose the length before starting and keep the result even if it looks odd.

A score of 80% means the predictor guessed four out of every five moves correctly. A score near 50% means this particular predictor had little success. A pattern can still exist that the program failed to learn.

## What the predictor remembers

Seven models look at the most recent 0 through 6 choices. For example, the two-choice model counts how often you chose right or left after the particular pair you just entered. The zero-choice model tracks your overall preference. A model joins the vote as soon as it has enough history.

For a given history with `R` previous right choices and `L` previous left choices immediately following it, the model estimates

```text
P(right) = (R + 0.5) / (R + L + 1)
```

The half counts give an unseen context equal chances and keep the probabilities away from zero and one. Each model starts with a score of zero. After each move, its score becomes `0.96 × old score + ln(2 × p)`, where `p` is the probability it gave the observed choice. This discounts old evidence about model performance. The counts themselves retain the full round.

The program weights each vote by the exponential of that model's score and averages the probabilities. It chooses the more probable side, breaking ties at random. Click **New round** to discard the history, scores and next guess.

## Reading the result

For independent fair flips, every guess has a 50% chance of being correct even if the predictor uses all prior flips. The final percentage in the note is the probability of getting *at least* the observed number of hits under that assumption, using the binomial distribution. It is a one-sided comparison for a single round of a fixed length. Picking your most striking result after many rounds changes the odds.

**Save CSV** exports the choices and predictions so far. In `choice` and `guess`, 0 means left and 1 means right. `p_right` is the probability assigned to right before your move, `hit` marks a correct guess and `cumulative_hits` is the running total. All data stays in the open page until you reset or leave.
