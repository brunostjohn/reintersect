# Discord reply chain classification baselines

This eval measures the Jev questions that decide whether a Discord inline reply chain becomes its
own Reintersect conversation (`apps/background-jobs/src/chatImport/replyChains/questions.ts`). It
runs the production chain builder, state builder and Jev call unchanged against a synthetic,
labelled corpus.

## Corpus

`REPLY_CHAIN_CORPUS_VERSION` `2026-10-04.1`: 176 hand-written synthetic chains in
`../cases/`, 96 labelled promote and 80 labelled keep. No real Discord content is used.

- Promote: question and answer, troubleshooting, planning an event or release, a decision with
  pushback, a link with discussion, code help with snippets, moderation and rules talk.
- Keep: banter, memes, short reactions ("lol", "same", emoji), reaction chains, greetings,
  copypasta, friendly trash talk ("gg ez", "skill issue"), one quip answered by several people.
- Hard cases (`hard: true`): banter that turns substantive, a question answered with "idk" (with
  and without a later real answer), one author replying to themselves, Spanish, German, French and
  Portuguese chains, chains of 36 to 42 messages (the state keeps the first 20 and last 10), links
  or attachments with no text, and thread starter attachments that continue or ignore the thread.

`--seed` only changes which display names the authors get.

## Commands

From `apps/background-jobs`:

```bash
pnpm evals chat-import reply-chains run --offline
infisical run --env=dev -- pnpm evals chat-import reply-chains run --runs=3
pnpm evals chat-import reply-chains rescore <run.json> --conversation-min=0.6 --small-talk-max=0.5
pnpm evals chat-import reply-chains compare <baseline.json> <candidate.json>
```

- `run --offline` makes no network call. It checks corpus integrity (at least 160 cases, unique
  ids, a promote share between 0.4 and 0.6, every category present), rebuilds every chain with
  `buildReplyChains` alone and interleaved per channel with bot replies and thread noise, and
  builds every Jev state.
- `run` asks Jev once per case per run (176 requests per run) with the production questions and
  writes the artifact to `.claude/experiments/chat-import-reply-chains/` unless `--out=` names a
  path. It needs `TYPESAFE_API_KEY`. `--model=` overrides `AI_CHAT_IMPORT_REPLY_CHAINS_JEV_MODEL`
  and the threshold flags override the constants for the headline numbers.
- `rescore` recomputes every metric from a saved artifact with other thresholds, without Jev.
- `compare` prints pooled precision, recall, F1, misses, per-signal AUC, tokens and latency for two
  artifacts and warns when the corpus, questions, model or seed differ.

## Metrics and gates

Precision and recall of "promote" per run and pooled across runs, the false positives and false
negatives by case id, accuracy per category, the AUC of each signal (`conversation`, one minus
`smallTalk`, `substance`), input tokens and latency p50/p95, and a sweep over
`conversationMin` 0.3 to 0.9, `smallTalkMax` 0.3, 0.5, 0.7 or 1, and `substanceMin` 0, 1/3, 0.5 or
2/3, sorted by recall. A run fails when any case answer failed, no token usage was recorded, or
pooled precision at the configured thresholds is below 0.90.

## Decision rule

Pick the sweep row with pooled precision of at least 0.90 and the best recall over three online
runs, then set `CONVERSATION_MIN`, `SMALL_TALK_MAX` and `SUBSTANCE_MIN` in `questions.ts` and bump
`REPLY_CHAIN_QUESTIONS_VERSION` whenever a question's wording changes.

## Recorded baselines

2026-10-04, corpus `2026-10-04.1`, questions `2026-10-04.1`, `jev-1.13.0`, 3 runs (528 requests, 0
failed): at `CONVERSATION_MIN` 0.5, `SMALL_TALK_MAX` 0.5, `SUBSTANCE_MIN` 0.333 pooled precision 1.000,
recall 0.979, F1 0.989; no false positives; the only misses are two of the three one-author
self-reply chains in every run. Signal AUC 1.000 for all three, so the synthetic corpus separates
cleanly and real servers will be harder. The loosest passing row (0.3 / 0.3 / 0.333) adds one
self-reply chain (recall 0.990); the shipped constants stay at the middle row so a real-world
miss errs towards keeping chatter in the archive. Mean 812 input tokens per chain, latency p50
768 ms, p95 1041 ms.
