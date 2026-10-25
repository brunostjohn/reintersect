# Voice memo summary gold calls

Every fixture here is synthetic. This file records how the items the model returned but the gold
did not expect were judged, so later gold edits follow the same rule. The first review covers the
paid run of 2026-10-23 (`openai/gpt-5.6-luna`, prompt `2026-10-23.3`, 22 fixtures, 3 runs); the
numbers are in `../baselines/README.md`.

## The rule

- An extra item that states a faithful, useful fact, status or agreement that no matched item
  already carries becomes an `optional` gold item. Optional items never count toward recall, and a
  matched one no longer costs precision.
- An extra item that restates a matched item (a request and its acceptance, one plan said twice),
  carries the wrong kind, or brings back something the memo withdrew stays unmatched and keeps
  counting against precision. A gold item with two allowed kinds, such as `["ask", "action"]`,
  already means "one item here".
- New optional items get one kind (unless the row below says otherwise) and a keyword only the
  intended extra says, so a slot cannot absorb an error, and no owner or addressee, so they stay out
  of the people accuracy denominators.
  The matcher fills required items first, so an optional slot never takes a required match.

## Calls from the 2026-10-23 run

| Fixture | Extra item (runs) | Call |
| --- | --- | --- |
| 05 | action "Send the DNS records this afternoon" beside the ask for them (1) | Error, duplicate. The ask at s4 and its acceptance at s5 are one item; runs 2 and 3 returned one. |
| 06 | action "Share the rough cut on Monday" beside the ask for it (2, 3) | Error, duplicate, as in 05. |
| 08 | note "Legal cannot sign until the security questionnaire is received" (2) | Optional note, keyword `legal`. It is why the ask matters. |
| 09 | agreement "Proceed with the $40,000 pilot budget" (1, 2, 3) | Optional, keywords `forty thousand`, `40`. Noah accepting the number is a different thing from Sam reporting it. This slot allows `agreement` or `note` so the order of the two budget items cannot turn a correct answer into an error; a third budget item still counts. |
| 10 | note "The signed order form is in Ines's inbox" (1, 3) | Optional note, keyword `inbox`. |
| 11 | note "The insurance certificate is still pending from the broker" (1, 2, 3) | Optional note, keyword `insurance`. It is the status of the open insurance ask. |
| 12 | note "Finance meets on Thursday" (1, 3) | Optional note, keyword `Thursday`. |
| 12 | ask "Share the pilot budget" at s0 (1, 2, 3) | Error, duplicate. Noah's question and Sam's "next week" are one item, the gold action, and the ask is already the open wait. |
| 13 | agreement on the training schedule beside a note of the same schedule (2) | Error, duplicate of the existing optional schedule slot. |
| 14 | agreement "Hold the onboarding flow review on Wednesday" (1, 2, 3) | Optional agreement, keyword `Wednesday`. Ben settles the date; booking the room is a separate action. |
| 19 | note "The billing fix pull request is blocking the release" (1) | Optional note, keyword `block`. |
| 21 | note "The logo files are in the shared drive" (1, 2, 3) | Optional note, keyword `shared drive`. The memo still ends with nothing to do. |
| 21 | ask "Send Lena the logo files" (2) | Error. The ask was withdrawn at s2. |
| 22 | ask "Update your environment" beside the note and Sam's action (2) | Error. The heads up to Sam is one note, the gold `["note", "ask"]` slot, and the ask restates it. |

Replay a stored run against the current gold with no model call:

```bash
pnpm evals voice memo-summary rescore <report.json> [--out=<report.json>]
```
