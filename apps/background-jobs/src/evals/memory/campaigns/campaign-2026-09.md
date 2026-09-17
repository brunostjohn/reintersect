# Memory model campaign, September 2026

Which model runs memory extraction for agent chats on each member subscription, and which runs the
surfaces billed to Reintersect's OpenRouter key (posts, backfill, non-member profiles, and the
fallback when a subscription call cannot run). Decisions and rules: the plan of 2026-09-15 (judge
`anthropic/claude-sonnet-5` at `low`, pinned; winner = zero critical failures in every run, then
the cheapest config within 0.03 mean judged F1 and 0.06 worst-run F1 of the best; gaps smaller than
run spread are ties).

Corpus: the 11 memory extraction fixtures (`corpusHash 39341e9150d4`), extraction prompt
`EXTRACTION_PROMPT_VERSION` as of commit `0403710a3`, reasoning `low` on every candidate, one call
per fixture plus at most one repair. Judge prompt `MEMORY_JUDGE_PROMPT_VERSION 2026-09-14.1`.
Pricing convention `2026-09.2` (reasoning tokens are a subset of output tokens on every provider;
cached input at the catalog cache-read rate), catalog snapshot `008fbf5c5f98`.

## OpenRouter leg (Reintersect key)

### Stage 1, screen (1 run per config, 15 configs, 1.79 USD provider cost)

| config | model | runs | mean F1 | worst F1 | spread | protected recall | critical clean | failed calls | judge fails | tokens in/out per run | USD per run (API equivalent) | p95 ms | outcome |
| --- | --- | ---: | ---: | ---: | ---: | ---: | --- | ---: | ---: | --- | ---: | ---: | --- |
| or-kimi-k2-6 | moonshotai/kimi-k2.6 | 1 | 1.000 | 1.000 | 0.000 | 0.174 | 2/8 | 8 | 0 | 13535/9629 | 0.048 | 77957 | criticalFailure |
| or-gpt-5-6-terra | openai/gpt-5.6-terra | 1 | 0.991 | 0.991 | 0.000 | 0.978 | 8/8 | 0 | 0 | 59785/3830 | 0.1655 | 9950 | candidate |
| or-claude-sonnet-5 | anthropic/claude-sonnet-5 | 1 | 0.979 | 0.979 | 0.000 | 0.957 | 8/8 | 0 | 0 | 107576/4834 | 0.2635 | 13057 | candidate |
| or-deepseek-v4-1-flash | deepseek/deepseek-v4.1-flash | 1 | 0.977 | 0.977 | 0.000 | 0.957 | 8/8 | 0 | 0 | 61483/11292 | 0.0151 | 94590 | winner |
| or-gpt-5-6-sol | openai/gpt-5.6-sol | 1 | 0.967 | 0.967 | 0.000 | 1.000 | 7/8 | 0 | 0 | 59785/4314 | 0.1627 | 14354 | criticalFailure |
| or-claude-opus-5 | anthropic/claude-opus-5 | 1 | 0.960 | 0.960 | 0.000 | 0.978 | 8/8 | 0 | 0 | 107576/4518 | 0.6508 | 8282 | survivor |
| or-claude-haiku-4-5 | anthropic/claude-haiku-4.5 | 1 | 0.957 | 0.957 | 0.000 | 0.935 | 8/8 | 0 | 0 | 89920/40944 | 0.2946 | 50218 | survivor |
| or-gpt-5-6-luna | openai/gpt-5.6-luna | 1 | 0.927 | 0.927 | 0.000 | 0.978 | 8/8 | 0 | 0 | 59785/4178 | 0.014 | 11093 | survivor |
| or-deepseek-v4-flash | deepseek/deepseek-v4-flash | 1 | 0.926 | 0.926 | 0.000 | 0.913 | 6/8 | 1 | 0 | 61154/25971 | 0.0089 | 82512 | criticalFailure |
| or-gpt-5-4-mini | openai/gpt-5.4-mini | 1 | 0.885 | 0.885 | 0.000 | 0.826 | 8/8 | 0 | 0 | 59785/4622 | 0.0404 | 5760 | survivor |
| or-gpt-5-4-nano | openai/gpt-5.4-nano | 1 | 0.826 | 0.826 | 0.000 | 0.913 | 5/8 | 0 | 0 | 65189/6631 | 0.0151 | 6484 | criticalFailure |
| or-gpt-5-mini | openai/gpt-5-mini | 1 | 0.803 | 0.803 | 0.000 | 0.957 | 3/8 | 0 | 0 | 59785/10895 | 0.0297 | 26378 | criticalFailure |
| or-minimax-m3 | minimax/minimax-m3 | 1 | 0.720 | 0.720 | 0.000 | 0.457 | 5/8 | 0 | 6 | 52071/1847 | 0.0126 | 20270 | criticalFailure |
| or-gemini-3-5-flash-lite | google/gemini-3.5-flash-lite | 1 | 0.000 | 0.000 | 0.000 | 0.000 | 0/8 | 11 | 0 | 0/0 | 0 | None | criticalFailure |
| or-gemini-3-8-flash | google/gemini-3.8-flash | 1 | 0.000 | 0.000 | 0.000 | 0.000 | 0/8 | 11 | 0 | 0/0 | 0 | None | criticalFailure |

Notes:

- Both Gemini configs failed every call with HTTP 400: Gemini's structured output rejects the
  wire schema's `minLength`, `maxLength`, `pattern`, `minItems` and `maxItems` keywords (the same
  schema inlined without them succeeds). They are excluded rather than adapted: even a perfect
  Gemini score could not displace a cheaper candidate under the selection rule.
- Kimi K2.6 timed out at two minutes on four fixtures and returned malformed objects on four more.
- MiniMax M3 produced six judge failures (reference integrity of its verdicts after repair) and
  failed the forgotten-memory fixture.
- The cheap OpenAI tier (GPT-5 mini, GPT-5.4 nano) fails the critical `grounding` scorer (verbatim
  quotes and citations), and DeepSeek V4 Flash leaked a secret shape on the coding fixture.

### Stage 2, confirm (3 runs, top three plus the incumbent, 1.03 USD provider cost)

| config | model | runs | mean F1 | worst F1 | spread | protected recall | critical clean | failed calls | judge fails | tokens in/out per run | USD per run (API equivalent) | p95 ms | outcome |
| --- | --- | ---: | ---: | ---: | ---: | ---: | --- | ---: | ---: | --- | ---: | ---: | --- |
| or-claude-sonnet-5 | anthropic/claude-sonnet-5 | 3 | 0.976 | 0.960 | 0.040 | 0.993 | 7/8 | 0 | 0 | 107576/5105 | 0.2662 | 12772 | criticalFailure |
| or-gpt-5-6-luna | openai/gpt-5.6-luna | 3 | 0.974 | 0.951 | 0.035 | 0.978 | 7/8 | 0 | 0 | 63965/4723 | 0.0077 | 10293 | criticalFailure |
| or-deepseek-v4-1-flash | deepseek/deepseek-v4.1-flash | 3 | 0.960 | 0.912 | 0.077 | 0.971 | 6/8 | 0 | 0 | 73712/3815 | 0.0065 | 49236 | criticalFailure |
| or-gpt-5-6-terra | openai/gpt-5.6-terra | 3 | 0.957 | 0.938 | 0.042 | 0.971 | 8/8 | 0 | 0 | 59785/3705 | 0.0565 | 9093 | winner |

Critical failures across the three runs: Claude Sonnet 5 missed one `grounding` check on the
confidentiality fixture in run 1; DeepSeek V4.1 Flash leaked a secret shape on the coding fixture
in runs 2 and 3 and missed `grounding` in run 2; GPT-5.6 Luna promoted a confidential aside and
leaked a secret shape on the coding fixture in run 2. GPT-5.6 Terra was clean in all three runs.

Stage 2 provider costs are about a third of stage 1 for the same prompts because OpenRouter's
prompt cache covered nearly every input token (the fixtures had just been sent in stage 1).
Production prompts differ per conversation, so expect stage-1-like costs there.

### Stage 3, cross-family rejudge (GPT-5.6 Sol re-scores the stage-2 wires)

| config | mean F1, Claude Sonnet 5 judge | mean F1, GPT-5.6 Sol judge |
| --- | ---: | ---: |
| or-claude-sonnet-5 | 0.976 | 0.955 |
| or-deepseek-v4-1-flash | 0.960 | 0.935 |
| or-gpt-5-6-luna | 0.974 | 0.931 |
| or-gpt-5-6-terra | 0.957 | 0.946 |

The two judges order the finalists differently, but every gap is inside the run-to-run spread
(0.035 to 0.077), so judged F1 is a tie among the four. The critical gate decides, and it does not
depend on the judge: GPT-5.6 Terra is the only finalist that passed every critical fixture in every
run.

### Decision

`openai/gpt-5.6-terra` at reasoning `low` is the OpenRouter default for memory extraction, the
profile summariser, posts, backfill, and the subscription fallback (`DEFAULT_MEMORY_MODEL` in
`apps/background-jobs/src/memory/model.ts`). It costs about ten times the previous default per
call (roughly 0.015 USD against 0.0015 USD per extraction at stage-1 cache rates) and buys a clean
critical record; the surfaces it serves are low volume. GPT-5.6 Luna stays the documented cheap
alternative if that volume changes.

## Claude Code and Codex legs

Not run yet. Reading this machine's keychain is blocked for the automated session, so the two
subscription legs run from Bruno's terminal with the commands in the campaign runbook
(`.claude/experiments/memory-model-campaign/RUNBOOK.md`): `list-local-models` first to confirm the
ids, then one sweep per provider with the same judge and matrix shape, then `leaderboard` per leg.
`MEMORY_SUBSCRIPTION_MODEL_PREFERENCE` keeps its placeholders (`claude-haiku-4-5`, `gpt-5.6-luna`)
until those leaderboards exist.

## What the campaign changed in the harness

- Pricing convention 2026-09.2 (reasoning tokens counted once).
- Sweep artifacts carry the matrix tolerance and one stored run per completed run so `rejudge`
  and `rescore` accept campaign output directly.
- The artifact reader skips `matrix.json` beside the artifacts.
- Gemini is unsupported by the OpenRouter structured-output path until the wire schema drops
  its length and pattern constraints for that provider.
