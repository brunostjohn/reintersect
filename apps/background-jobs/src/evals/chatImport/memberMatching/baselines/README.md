# Chat import member matching baselines

The chat import suggests which imported Slack or Discord person is an existing workspace member
(`apps/background-jobs/src/chatImport/memberSuggestions/`). The pipeline runs in four steps:

1. A deterministic shortlist picks at most five people per member.
2. One classifier call per member picks one of them or nobody.
3. Deterministic guards (`guards.ts`) drop picks that break the matching rules.
4. `assign.ts` keeps picks at or above the confidence floor and drops any person or member picked
   twice.

An admin accepts every suggestion before anything links. A wrong link is far worse than a miss, so
the eval gates on precision.

Raw artifacts stay out of Git under the ignored `.claude/experiments/chat-import-matching/`
directory at the repository root.

## Commands

Run from `apps/background-jobs`:

```bash
pnpm evals chat-import matching validate
pnpm evals chat-import matching run --offline [--split dev|held-out|all]
infisical run --env=dev -- pnpm evals chat-import matching run --classifier llm [--split held-out]
infisical run --env=dev -- pnpm evals chat-import matching run --classifier jev [--split held-out]
pnpm evals chat-import matching rescore <run.json> [--floor high|medium] [--guards on|off] [--with <other-run.json>] [--with-min-same <0..1>]
pnpm evals chat-import matching compare <baseline.json> <candidate.json>
```

- `validate` checks both splits. It checks unique ids, that every member has a gold answer and
  every gold person exists, and that no case id is in both splits. The dev split must cover every
  category, have at least 120 member-level cases and be at least 40% gold null. The held-out split
  must have at least 30 cases, all tagged `held-out`.
- `run --offline` builds the shortlists only. It makes no network call and costs $0.
- `run` without `--offline` calls the classifier for every member with a non-empty shortlist.
  - `--split` picks the corpus (default `dev`).
  - `--classifier jev|llm` defaults to `AI_CHAT_IMPORT_MATCH_CLASSIFIER`.
  - `--model <id>` defaults to `AI_CHAT_IMPORT_MATCH_MODEL`.
  - `--reasoning <effort>` defaults to `AI_CHAT_IMPORT_MATCH_REASONING`.
  - Also: `--jev-model <id>`, `--runs <1..5>` (default 3), `--seed <n>` (shuffles the order
    people are listed in each run), `--categories <a,b>` (only cases carrying one of those tags)
    and `--out <path>`.
  - Jev needs `TYPESAFE_API_KEY`. Without it, or when a Jev call fails, the member falls back to
    the LLM and the table counts it under `jev fallbacks`.
  - The artifact keeps each member's raw pick, the guard that dropped it (if any) and the Jev
    signals.
- `rescore` reapplies the guards, both floors and the conflict rule to the answers stored in an
  artifact. It makes no model call.
  - `--guards off` reproduces the raw classifier.
  - `--with <other-run.json>` keeps a pick only when the other artifact's answer for the same run,
    case and member picked the same person.
  - `--with-min-same <x>` also requires that answer's Jev `same` signal to be at least `x`.
  - `--floor` picks the floor for the gate line and the false positive list.
- `compare` prints both identities and warns when the corpus, prompt, Jev questions, floor, runs,
  seed, split or categories differ. It then prints per-metric and per-category deltas.

## Corpus

`corpus/` holds synthetic, hand-written cases, never real Slack or Discord content. Each case lists
workspace members, imported people and the gold person for every member, or null. Fillers are drawn
with `CORPUS_SEED` so the shortlist has a crowd to reject: six seeded filler people for every
Discord case (gamer handles and decorated nicknames), four for every Slack case (real-looking
names). Bump the split's version whenever a case, a gold answer or the filler pool changes.

- **Dev split** (`CHAT_IMPORT_MATCHING_CORPUS_VERSION`, `decoration.ts`, `identity.ts`,
  `ambiguity.ts`, `slack.ts`): 82 cases, 149 member-level cases, 68 gold null (45.6%).
  - Every string is the real Unicode a person would type: mathematical script, fraktur,
    double-struck and bold fonts, fullwidth and spaced letters, circled, squared, negative squared
    and regional indicator letters, small caps, zalgo marks, emoji and joined emoji, clan, stream
    and status tags, pronouns, leetspeak, xX wrappers, Cyrillic and Greek homoglyphs, zero-width and
    right-to-left characters, Hangul filler names and legacy discriminators.
  - Identity cases: server nicknames against global names, initials with years, a username that is
    another member's email name, reversed names, nicknames against legal names, single-word names,
    Cyrillic, Greek and CJK names, joke handles, accents and apostrophes.
  - Ambiguity cases: two members and one person, one member and several people, impostors, and
    people who fit two members equally.
  - Slack cases: personal emails, display-name nicknames, `firstname.lastname` on another domain,
    and guests.
- **Held-out split** (`CHAT_IMPORT_MATCHING_HELD_OUT_VERSION`, `heldOut.ts`, category `held-out`):
  36 cases, 46 member-level cases, 21 gold null (45.7%). It was written before the guards were
  built, and nothing was tuned against it afterwards. It covers patterns the dev split does not:
  - names: middle initials, hyphenated surnames, `Surname, I.` and `Surname, Given` order, a
    nickname missing from the table (Bea), title prefixes, surname typos and transpositions, a legal
    name for a member who uses the nickname, a short member name matched by the long one;
  - scripts and glyphs: upside-down text, strikethrough marks, circled initials, Cyrillic full
    names, Arabic and Hangul names, dotted letters, a homoglyph inside a username;
  - display names: emoji-only, job titles, company tags, joke displays over a handle that is the
    email name;
  - traps: surname-only matches, crossed and split identities, Slack family-name-first order and
    partner-company guests.

## Guards

`guards.ts` drops a classifier pick when any of these holds. The checks reuse the shortlist's
evidence (`evidence.ts`) and contain no corpus strings:

| Guard | Rule |
| --- | --- |
| `weakEvidence` | Nothing beyond one name part links the person to the member. Strong evidence means: first and last name; the full fused name; a handle built from the name (`mortiz`, `ortizm`, `mayao`, nickname plus surname such as `jesspark`, nickname plus initial such as `mikeb`); first name plus a surname-initial token; or a distinctive email name. An email name that is only a name part counts only for a single-word member, and only when it equals the person's username or email. |
| `handlePointsElsewhere` | The person's username or email is another member's identity handle and not this member's. |
| `conflictingName` | A two-word display or real name names someone else, and no name field supports the member. |
| `fitsAnotherMember` | Another member also plausibly fits the person, meaning strong evidence with neither of the two guards above. |
| `anotherCandidateFits` | Another shortlisted person plausibly fits this member and is not better explained by another member. |

## Metrics and gates

Every run reports the following at both the `high` and the `medium` floor:

| Metric | Meaning |
| --- | --- |
| precision | Correct suggestions over suggestions |
| recall | Correct suggestions over members with a gold person |
| FP | Suggestions that are not the gold person, listed with the case id |
| shortlist recall | Members with a gold person whose gold person is in their shortlist |
| model calls | Members with a non-empty shortlist |
| llm, jev, jev fallbacks, unanswered, invalid | Who answered, how often Jev fell back, members with no answer, answers outside the shortlist |
| cost $ | OpenRouter cost plus Jev input tokens at $0.042 per million |

The table also breaks the metrics down by category, at the `high` floor.

| Gate | Threshold | Mode |
| --- | --- | --- |
| shortlist recall | at least 0.97 per run | offline and online |
| precision at the configured floor | at least 0.98 per run | online |
| unanswered members | at most 0 per run | online |
| online runs | at least 3 | online |

Recall is reported against a target of 0.80 and does not gate.

## Decision (2026-10-04)

**Classifier `llm` (`openai/gpt-5.6-luna`, low reasoning) with the guards, floor `medium`.** These
are `CHAT_IMPORT_MATCH_DEFAULT_CLASSIFIER` and `CHAT_IMPORT_MATCH_CONFIDENCE_FLOOR`. Among the
configurations that pass precision ≥ 0.98 in all three dev runs, it has the best recall.

Source artifacts: `online-1791127156918.json` (LLM) and `online-1791127081063.json` (Jev). Both
are dev split, corpus `2026-10-04.1`, prompt `2026-10-04.1`, 3 runs, seed 1. The numbers below are
`rescore` means over the three runs; the min column is the lowest per-run precision at that floor.

| Configuration | P high | R high | FP high | min P high | P medium | R medium | FP medium | min P medium |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| LLM, guards off | 0.900 | 0.885 | 8 | 0.878 | 0.857 | 0.909 | 12.3 | 0.831 |
| LLM, guards on | 1.000 | 0.881 | 0 | 1.000 | 0.995 | 0.905 | 0.3 | 0.986 |
| Jev, guards off | 0.970 | 0.403 | 1 | 0.969 | 0.876 | 0.609 | 7 | 0.873 |
| Jev, guards on | 1.000 | 0.403 | 0 | 1.000 | 1.000 | 0.609 | 0 | 1.000 |
| LLM kept when Jev agrees, guards off | 0.975 | 0.634 | 1.3 | 0.962 | 0.945 | 0.642 | 3 | 0.927 |
| LLM kept when Jev agrees, guards on | 1.000 | 0.634 | 0 | 1.000 | 1.000 | 0.642 | 0 | 1.000 |
| Jev kept when LLM agrees, guards off | 1.000 | 0.403 | 0 | 1.000 | 0.939 | 0.572 | 3 | 0.922 |
| Jev kept when LLM agrees, guards on | 1.000 | 0.403 | 0 | 1.000 | 1.000 | 0.572 | 0 | 1.000 |

What the guards tripped on the LLM artifact (all runs): `weakEvidence` 24, `fitsAnotherMember` 7,
`handlePointsElsewhere` 3, `conflictingName` 3, `anotherCandidateFits` 1. The one false positive
left at `medium` is "Beth T / bethany_t" for Elizabeth Turner (run 3).

Caveat: the guards were designed against these same dev false positives, so the dev precision
above is optimistic. The held-out split decides. If an online held-out run shows precision below
0.98 at `medium` but at least 0.98 at `high`, set the floor back to `high`, which costs about 0.02
recall on dev. If held-out fails at `high` too, the guard-free fallback that passes on dev is "Jev
kept when LLM agrees" at `high`, with recall 0.40.

## Baselines

### Offline 2026-10-04

- Dev `2026-10-04.1`: 149 members, 81 matchable, 142 need a classifier call, shortlist recall
  1.000. Gates pass.
- Held-out `2026-10-04.1`: 46 members, 25 matchable, 42 need a call, shortlist recall 0.960. The
  shortlist gate fails: the one miss is "Bea / bealang" for Beatrice Lang, a nickname missing from
  the table.
- Guards on held-out gold, offline (no model): 3 of 25 gold people would be dropped.
  - "Bea / bealang" (`weakEvidence`).
  - "Rita (Acme) / rita_okoye" (`conflictingName`): a company tag read as a surname.
  - "the snack goblin / r.okoye" (`conflictingName`): a joke display over an email-name handle.
- 1 of 19 gold-null held-out candidates passes every guard: "Ana / tomlee" for Tom Lee.

None of these held-out findings has been fixed. Fixing them would tune against the held-out split.

### Online held-out

2026-10-04, held-out `2026-10-04.1`, prompt and Jev questions `2026-10-04.1`, 3 runs, guards on,
floor `medium` (46 members, 25 matchable, 42 calls per run, 0 unanswered):

| Configuration | precision per run | mean recall | FP per run |
|---|---|---|---|
| LLM (`openai/gpt-5.6-luna`, low) | 1.000, 0.957, 0.957 | 0.880 | 0, 1, 1 |
| Jev (`jev-1.13.0`) | 1.000, 1.000, 1.000 | 0.560 | 0 |
| LLM kept when Jev agrees | 1.000, 1.000, 1.000 | 0.600 | 0 |

The only LLM false positive is the predicted "Ana / tomlee" for Tom Lee (a one-word display name
naming someone else; guard (d) only reads two-word names). Shortlist recall 0.960 (the missing
"Bea" nickname). Neither is fixed, to keep the split honest.

Decision (Bruno, 2026-10-04): ship the LLM with guards at floor `medium`. Every suggestion is
reviewed by the admin before anything links, and the row shows the conflicting display name, so
the residual ~3% wrong picks are caught in review while recall stays near 0.88. The Jev agreement
ensemble stays available through `rescore --with` if review data later shows bad picks getting
accepted. Revisit with a fresh held-out split before changing the prompt, guards or floor.
