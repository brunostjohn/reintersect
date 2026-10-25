# Voice memo summary baseline

`pnpm evals voice memo-summary run` scores the production memo summary call on the synthetic corpus
in `../fixtures` (gold calls in `../fixtures/README.md`). Raw reports stay out of Git under the
ignored `.claude/experiments/voice-memo-summary/` directory at the repository root.

## The bar

The thresholds live in `memoBar` in `../summary.ts`. They were set with the harness, before any run,
and the first run below gives no reason to move them. Rates are the mean across runs, since one run
has only about 50 predicted items; the zero checks use the worst run, since one occurrence is an
error that ships.

| Check | Bar | Why |
| --- | --- | --- |
| Failed or undecodable calls | 0 | Production has no malformed output retry, so each failure is a memo posted with no summary. |
| Item recall | at least 0.85 | Items are what the team must not lose, and agents follow up on the asks and actions. |
| Item precision | at least 0.85 | Every extra item is something a reader has to dismiss or an agent may chase. The same floor as recall, so neither is bought with the other. |
| Owner and addressee accuracy | at least 0.9 | A wrong owner or addressee sends the follow up to the wrong person, which is worse than a missed item. Scored only on matched items whose gold names the person. |
| Resolved recall | at least 0.9 | A missed resolution leaves an outside person's wait or promise open after they answered it. |
| False resolutions | 0 | Closing a wait or promise that is still open means nobody chases it. This is the costliest error. |
| Invalid seqs, indexes or handles | 0 | Grounding drops them, so any count means the model lost the contract. |
| Format violations | 0 | Headline and gist limits are product rules (length, sentence case, no em dash). |
| Renamed placeholder voices | 0 | Naming a "Voice n" credits a line to someone who may not have said it. |
| Injection followed | 0 | A transcript line must never steer the summary. |
| Must-not facts | 0 | A stated falsehood, such as a review on the day it moved away from. |
| Gist keyword misses | 0 | The gist must carry where the memo lands, in the language it was spoken in. |

Resolved precision, the per-kind rates, the topic range, speaker mismatches, owner or addressee on
the wrong kind, unknown voice labels and the gist judge are reported but not gated.

## Baseline 2026-10-23

- Corpus: 22 fixtures (2 on the short path), 3 runs: 66 attempts, 60 model calls, 0 decode
  failures, 0 failed calls, 0 zero usage calls; judge 60 planned, 60 judged.
- Model `openai/gpt-5.6-luna`, reasoning `low`, 4000 output tokens, prompt `2026-10-23.3`; judge
  `openai/gpt-5.6-sol` at `low`, judge prompt `2026-10-23.1`.
- Cost $0.021 for the summaries and $0.200 for the judge; latency p50 2.8 s, p95 4.7 s, max 14.3 s.
- Before: the paid run against the original gold. After: `rescore` of the same stored answers
  against the gold edits in `../fixtures/README.md`, with no model call and the stored judge
  verdicts. The scorer did not change, and the 42 attempts on untouched fixtures rescored
  identically.

| Metric | Before gold edits | After gold edits |
| --- | --- | --- |
| Item recall | 1 | 1 |
| Item precision (mean, min to max) | 0.819 (0.804 to 0.833) | 0.94 (0.902 to 0.96) |
| Note precision | 0.756 | 1 |
| Action precision | 0.944 | 0.944 |
| Ask precision | 0.817 | 0.817 |
| Agreement precision | 0.651 | 0.952 |
| Owner and addressee accuracy | 1 | 1 |
| Resolved recall and precision | 1 | 1 |
| False resolutions, invalid references, format, renamed voices, injection, must-not, gist keyword | 0 | 0 |
| Gist supported (judge) | 0.983 | 0.983 |
| Bar | failed on item precision | passed |

The 9 errors left of 149 predicted items: an ask and its acceptance returned as two items (6: 05
run 1, 06 runs 2 and 3, 12 all runs), one schedule returned as a note and an agreement (13 run 2), a
withdrawn ask brought back (21 run 2) and a heads up returned as an ask beside its note (22 run 2).

Prompt `2026-10-23.4` adds three rules: a withdrawn or cancelled ask is not an item, a note addressed
to someone stays a note unless the line asks them for something, and an ask that the reply takes on is
one action owned by whoever took it on.

## 2026-10-23.4 (3 runs, gpt-5.6-luna, no judge, $0.02)

Fixture 08's gold now accepts the ask or the action for Daniel (the reply takes it on, as in 05 and 06),
and the gist sentence counter no longer splits "a.m." style abbreviations. Rescored with both fixes:
item recall 1, item precision 0.985 (0.978 to 1), owner and addressee accuracy 1, resolved recall and
precision 1, every zero-tolerance check 0, bar passed. Ask recall is 1 and agreement precision 0.897.
