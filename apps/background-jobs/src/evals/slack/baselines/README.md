# Slack circle grouping baselines

The Slack import groups channels into circles with a staged pipeline
(`apps/background-jobs/src/slackImport/grouping/pipeline.ts`): map (features, a text view, social
overlap, Leiden communities), naming (one model call per batch of communities plus a review),
escalation (label propagation, then Jev or an LLM for the channels propagation cannot place) and
assemble (General, circles, folds, skips and the activity probe list). This eval runs that pipeline,
unchanged, against a gold-labelled synthetic corpus.

The text view (`blendedTextNeighbors` in `@reintersect/slack-export/grouping`) averages two
neighbour lists per channel: TF-IDF cosine over name tokens, topic and purpose, and embedding cosine
after subtracting the mean embedding of the workspace, so the direction every channel shares (all
of them are Slack channels of one company) stops counting as similarity. A pair missing from one list
counts as 0 there, so embeddings without signal halve the lexical weight rather than add noise. With
`--embedding-model none` the view is TF-IDF alone.

Naming names every community it is given. The model's `coherent` flag is telemetry only (the
`slack_import.grouping.coherent` span attribute): naming no longer dissolves a community it calls
incoherent, so a naming model changes the partition only through the review's merges. Read naming
candidates by the judge and naming latency first and use F1 as a guard.

The accepted model-backed baseline is [Baseline 2026-10-01](#baseline-2026-10-01). Raw artifacts
stay out of Git under the ignored `.claude/experiments/slack-grouping/` directory at the repository
root.

## Corpus

`src/evals/slack/workspace/` generates deterministic workspaces from a seed and a size
(`generateWorkspace({ seed, channelCount: 120 | 400 | 905 | 2000, reveal })`): an org of
departments, teams, offices and people, then company, department, team, office, social, standing
project, short project, incident, app feed, webhook feed, human alert, human update, dormant,
Slack Connect, legacy, ambiguous and empty channels. The corpus version is
`SLACK_GROUPING_CORPUS_VERSION` in `generator.ts`. Bump it whenever the generator or the gold
changes; `compare` warns when two artifacts were scored on different corpus versions.

The channel kinds that exercise evidence:

- **App feeds** (`appFeed`) have one or two bot members, like an integration installed as an app.
- **Webhook feeds** (`webhookFeed`: `deploys`, `vercel-deploys`, `sentry-errors`,
  `linear-updates`, `github-prs` and more) have no bot member at all, like incoming webhooks and
  `chat:write.public` posts. Membership cannot find them; only authorship can.
- **Human alert channels** (`humanAlerts`: `incidents`, `oncall`, `prod-issues` and more) receive
  app alerts, but at least three people discuss them. Apps write 30% to 75% of their messages, so
  the upper end sits close to the feed threshold and a small sample can read past it. Gold: their
  team's circle, never a feed.
- **Human update channels** (`humanUpdates`: `product-updates`, `company-notifications`,
  `<department>-updates` and more) carry generic feed words, but people post in them. Gold: a
  circle.
- **Dormant channels** (`dormant`) have people in them and a last message one to thirty days
  before the window. Gold: `inactive`.
- **Unknown membership**: 3% of the placeable channels (gold circle, not General) come back with
  `membersUnknown: true` and no member ids under the OAuth reveals (`none` and `sample`), as when
  `conversations.members` fails. An export always knows membership. Gold: their real circle.

Every channel carries gold:

- its kind, its circle, its disposition (circle, fold or skip) and the skip reason;
- its true activity: messages in the 90 day window, active days, the newest message and the oldest
  message in the window;
- its authorship: bot messages in the window, distinct human authors and the posting apps' display
  names.

Gold skip reasons follow the pipeline's order. General is always a circle and a dead ephemeral
channel is a fold. After that come `archived`, `empty` (no active human member), `botFeed` (a feed
kind) and `inactive` (zero messages in the window, and only that). Every other channel has a gold
circle. Feeds always post in the window: a feed silent for 90 days carries no evidence that it is a
feed and is indistinguishable from a dormant channel, so the corpus does not generate one. Six
feeds in ten are written by apps alone; in the rest apps write 90% to 100% of the messages and one
person the remainder. A channel where people write more than 10% of the messages is a people
channel under the product rule, so the corpus never labels one a feed.
Authorship and unknown membership come from a separate PRNG stream, so they never shift the
channels themselves.

`scoreGrouping` scores one proposal against the gold:

- **F1 / ARI**: pairwise precision, recall and F1 over every pair of gold circle channels (same gold
  circle vs same proposed group), plus the adjusted Rand index. The table's F1 is the mean across
  seeds.
- **place**: placement coverage, the share of channels that must be placed that ended in a circle
  or a fold. A channel must be placed when its gold is a circle, or a fold that is neither archived
  nor silent in the window. An archived or silent ephemeral channel may truthfully stay in Slack as
  `archived` or `inactive`; that miss shows in fold recall instead. `placement.lostTo` counts the
  channels that were not placed by the skip reason that took them, or `missing`.
- **inact P/R**: precision counts a channel skipped as inactive as right when it truly has no
  message in the window (`inactive.silentPredicted`), so it measures the "inactive is proven"
  guarantee. Recall is against the gold `inactive` channels.
- **bot P/R**: detection of channels skipped as feeds against the gold feeds.
- **flag, flag P, wrong unflg**: a placed channel (circle member or fold) is right when its gold
  circle leads the group it landed in, by majority over the group's gold circle channels (ties all
  lead).
  - `flag` is the share of placed channels in `reviewChannelIds`.
  - `flag P` is the share of flagged channels that are wrong, and 1 when nothing is flagged.
  - `wrong unflg` is the share of placed gold-circle channels that are wrong and not flagged.
- **fold P/R, fold target**: ephemeral channels folded into a conversation, and whether the fold
  lands in the group where most of its gold circle lives.
- **circles / gold**: proposed groups (General included) against distinct gold circles.
- **structural failures**: failed runs plus runs where a channel is missing, duplicated or unknown,
  or General is missing or invented.

### Reveal modes

`--reveal` sets how much of the gold activity and authorship the pipeline sees.

**`sample`** (the default) simulates the snapshot's activity sweep over OAuth
(`src/slackImport/activitySweep.ts`), in `workspace/sweep.ts`:

1. **Budget.** The real sweep is time-boxed: it runs while the member lists load and for
   `SLACK_ACTIVITY_SWEEP_GRACE` (60 seconds) after, one request every `SLACK_ACTIVITY_SEARCH_PACE`
   (3 seconds). `scaledSweepBudget` (`workspace/evidence.ts`) models the member fetch as one minute
   per 100 channels and splits the requests between pages and probes, starting with a page:

   | Channels | Pages | Probes |
   | --- | --- | --- |
   | 120 | 22 | 22 |
   | 400 | 50 | 50 |
   | 905 | 101 | 100 |
   | 2000 | 210 | 210 |

   `--sweep-pages` and `--probe-budget` each replace one of the two numbers at every size.
2. **Alternation.** Like `sweepActivity`, the simulation takes a page, then a probe, then a page,
   and so on. A page reads 100 messages of the whole workspace, newest first. Each channel's window
   messages are spread evenly between its oldest and newest message in the window.
3. **Probes.** A probe goes to the first channel in the job's probe order that is not archived, has
   not shown up in a page so far and has not been probed: feed-like names and descriptions first,
   then the most non-bot members (or `memberCount` when membership is unknown), then name. A probe
   can therefore be spent on a channel a later page would have reached. It returns the full window
   count, the newest 20 messages as the sample, and coverage of the whole window, and it replaces
   whatever the pages show for that channel.
4. **Stopping.** The sweep stops when the pages have read the whole window (it is then exhausted,
   and every channel no page showed is proven inactive), when every unarchived channel has been
   seen or probed, or when both budgets are spent. When one budget runs out first, the other keeps
   going.
5. **Watermark.** The watermark is the time of the oldest message the pages read. A channel with
   messages after the watermark gets them as `sampledMessageCount` and `recentMessageCount`, with
   the app names, and `activityCoveredSinceMs` set to the watermark. A channel no page reached gets
   `recentMessageCount` 0 with the same partial watermark, so its activity stays unproven.
6. **Authorship is sampled, not averaged.** `sampledAuthorship` draws the sampled messages newest
   first, without replacement, from the channel's real bot and human messages, and gives each human
   message one of the channel's human authors at random. The draw is seeded from the channel's gold
   values, so it is the same on every run and a longer sample extends a shorter one. A sample that
   holds every message of the channel is exact. The pipeline needs
   `BOT_FEED_MIN_SAMPLED_MESSAGES` (10) sampled messages before it trusts authorship, and calls a
   channel a feed when apps wrote at least `BOT_FEED_MIN_BOT_SHARE` (0.9) of the sample and at most
   one person wrote the rest, so a noisy sample of a mixed channel can land on either side.

The workspace report's `sweep` records pages, the watermark, covered days, channels reached and
channels probed. Summary rows show the mean covered days as `sweep d`.

**`none`** is OAuth without `search:read`: every activity and authorship field is null. Production
now requires `search:read`, so this mode measures the name and membership rules alone.

**`export`** shows what an export's day files give: `activeDaysInWindow`, the newest message, the
full window count as both recent and sampled messages, exact authorship, coverage of the whole
window and known membership.

Evidence from `sample` and its probes never proves a channel with messages in the window inactive;
`reveal.test.ts` checks this at every size. At the scaled budgets the sweep covers about 5.5 days
at 120 channels and a little over 4 at 400, 905 and 2000. Most inactive channels therefore stay
unproven and are placed. Feeds that post less than daily can be missed by both the sweep and
the probes, which leaves them to the name rules.

`--probe` runs the pipeline once, reveals full-window probe evidence for the channels in the first
pass's `probeChannelIds` with `revealProbe`, then runs again from the first run's draft. The probe
list starts with the feed checks: channels left in Slack as a feed on their name alone, and placed
channels that look like a feed or whose few sampled messages all came from apps, each with fewer
than 10 sampled messages. The probed
pass records whether the map was reusable and how many channel decisions changed
(`changes.changed`). `changes.nonEvidence` counts the changes that neither enter nor leave an
evidence skip (`inactive` or `botFeed`); it is expected to stay 0.

### Gates

Every `run` checks each summary row (size and pass) against the gates in `grouping/gates.ts`. It
prints a gate table with `ok` or `FAIL` per gate under the summary, records the checks in the
artifact's `gates`, and after writing the artifact exits non-zero with
`SlackGroupingGateFailedError`, naming every failed check.

| Gate | Threshold | Reveal modes |
| --- | --- | --- |
| structural failures | at most 0 | every mode |
| placement coverage | at least 1.0 | `sample`, `export` |
| inactive precision | at least 1.0 | every mode |
| bot feed recall | at least 0.8 | `sample` |
| bot feed precision | at least 0.99 | `sample` |

The two feed gates are deliberately uneven. Leaving a people channel out as a feed is the costly
mistake, so precision is held near 1. A feed the proposal cannot prove yet is placed, probed after
the proposal and suggested as a feed once its sample is large enough, so recall at proposal time is
not maximised. The `probed` pass of a `--probe` run shows the recall those suggestions reach.

`none` cannot occur in production now that `search:read` is a required scope, so it runs as a
diagnostic with no coverage gate. There a human channel whose name alone reads as a feed
(`company-notifications`) has no evidence to clear it, and the contract's no-evidence rules may skip
it as a feed. The run still reports `place` for that mode, and the structural and inactive
precision gates still apply.

## Commands

Run from `apps/background-jobs`.

```bash
pnpm evals slack grouping run --offline --sizes 120,400,905,2000 --seeds 1,2,3
pnpm evals slack grouping run --offline --sizes 120,400,905,2000 --seeds 1,2,3 --reveal none
pnpm evals slack grouping run --offline --sizes 905,2000 --seeds 1,2,3 --sweep-pages 120 --probe-budget 300
infisical run --env=dev -- pnpm evals slack grouping run --sizes 120,400,905 --seeds 1,2,3
infisical run --env=dev -- pnpm evals slack grouping run --naming-model openai/gpt-5.6-luna --escalation llm --embedding-model none --probe
infisical run --env=dev -- pnpm evals slack grouping run --sizes 120 --seeds 1 --naming-model openai/gpt-oss-120b --naming-provider cerebras --escalation llm --escalation-model google/gemini-3.5-flash-lite --judge
pnpm evals slack grouping compare ../../.claude/experiments/slack-grouping/<baseline>.json ../../.claude/experiments/slack-grouping/<candidate>.json
```

`run` options: `--sizes` (default `120,400,905`), `--seeds` (default `1,2,3`),
`--reveal sample|none|export` (default `sample`), `--sweep-pages <n>` and `--probe-budget <n>`
(both only with `--reveal sample`; unset, each follows the size-scaled budget above), `--probe`, `--naming-model <id>`, `--naming-provider <slug,...>`, `--naming-reasoning <effort>`,
`--escalation jev|llm`, `--escalation-model <id>`, `--escalation-provider <slug,...>`,
`--escalation-reasoning <effort>`, `--embedding-model <id>|none`, `--stub-naming`,
`--stub-escalation`, `--judge` and `--out <path>`.
Model options default to the worker's `AI_SLACK_GROUPING_*` and `AI_SLACK_IMPORT_CLASSIFIER`
configuration. Jev is the default classifier; a Jev run needs `TYPESAFE_API_KEY`, and without it, or
for any channel Jev cannot place, escalation falls back to the LLM. The pass's `models.escalation`
says which model answered.

`--naming-provider` and `--escalation-provider` take comma separated OpenRouter provider slugs (for
example `cerebras`) as that stage's provider order. Evals always pin the order: every run sends it
with fallbacks off (`allowProviderFallbacks: false`), so a provider that cannot serve the model or
the JSON schema fails the call instead of silently moving to another host, and the scores belong to
the named provider. Production uses the same order as a preference: the worker sends it with
fallbacks on (`allowProviderFallbacks: true`), so OpenRouter serves from another host once the
listed providers fail or cannot serve the request. `--naming-reasoning` and `--escalation-reasoning`
take `none`, `minimal`, `low`, `medium`, `high` or `xhigh`. The worker reads the same settings from
`AI_SLACK_GROUPING_NAMING_PROVIDER`, `AI_SLACK_GROUPING_ESCALATION_PROVIDER`,
`AI_SLACK_GROUPING_NAMING_REASONING` and `AI_SLACK_GROUPING_ESCALATION_REASONING`. Unset, the
default naming model (`openai/gpt-oss-120b`) prefers `cerebras`
(`SLACK_GROUPING_NAMING_DEFAULT_PROVIDER_ORDER`), any other naming model is left to OpenRouter
routing, naming reasoning is left to the model, and escalation keeps `minimal` reasoning. A
configured provider order belongs to the configured model: when `--naming-model` or
`--escalation-model` names a different model, the eval drops that stage's configured provider order
unless the matching provider flag is given. Naming settings cover the naming batches and the review
call. The artifact identity records the resolved routing and `allowProviderFallbacks`, and the
table header and `compare` print it next to each model, for example
`openai/gpt-oss-120b via cerebras pinned`.

`--judge` adds a name quality pass after each successful pipeline pass. F1 and ARI score the
partition, not the names, so the judge (`openai/gpt-5.6-sol`, low reasoning, prompt
`slack-grouping-names-v2`, `src/evals/slack/grouping/judge.ts`) reads every proposed circle except
General with its name, emoji, description, channel count, up to eight channels as `name: topic` and
its gold mix (up to four gold circles among its channels with their counts, most common first, so a
broad circle spanning related groups is judged against the whole mix), 15 circles per call. It scores
`recognisable` from 1 (wrong or misleading) to 5 (a member would instantly recognise it) and flags
`generic` names such as "Team 3", "Misc" or "General Discussion" for a specific team. Summary rows
add `judge 1-5` (mean over every judged circle), `generic` (share flagged generic) and `judge $`,
kept apart from the pipeline `cost $`; `compare` adds their deltas and the judged and unjudged
circle counts, and warns when the two runs used different judges. A judge call retries transient
failures and one malformed answer, then leaves that batch's circles unjudged rather than failing the
run, so read `unjudged circles` before the mean. `--judge` sends the synthetic corpus to the judge
model; it is rejected with `--offline`.

`--stub-naming` and `--stub-escalation` swap one stage for its offline stub in an online run, for
stage ablation. `--stub-naming` names each community after its first channel without a model call;
`--stub-escalation` answers no escalated channel, so every channel propagation could not place
goes to its best-fit circle with a flag. Every other stage runs live, so `--stub-naming` measures
the map and escalation without naming quality in the way, and `--stub-escalation` measures how much
F1, flag precision and wrong-and-unflagged rate the escalation buys. Each rejects the routing flags of the stage it stubs. The artifact
identity records `stubs: { naming, escalation }`, reports a stubbed naming stage as `offline-stub`
and a stubbed escalation as classifier `none` with no escalation routing, the table header prints
`stubbed <stages>`, and `compare` warns when the two runs stubbed different stages.

`--offline` makes no model or classifier call at all, so it needs no keys and costs nothing; it
rejects every model, routing, stub and judge flag. The map uses TF-IDF, naming is a stub that names
each community after its first channel's name tokens, and escalation answers nothing. Every OpenRouter and Jev request dies under
`--offline`, so a stage that would have called a model fails loudly instead of degrading. Use it to
iterate on features, graph fusion, community detection, propagation thresholds and assembly. With
`--probe` it still runs the probed pass: under `--reveal sample` the probe list holds the channels
whose activity is unknown and the feed-like channels without an authorship verdict, none of which
need a model.

Every run writes the artifact (identity, per-size summary rows, gate checks, per-workspace sweep
reports and pass reports with the full score, stats, timings, cost and models, every judged circle
with its verdict under `--judge`, and failures), prints the summary and gate tables, and exits
non-zero when a gate fails. Stage times are p50/p95 across seeds in milliseconds.
The escalation column includes label propagation, which runs in that stage in production too.
Offline map and naming times are the real TF-IDF map and the stub; the escalation and assemble
times come from the pipeline. `compare` decodes two artifacts and prints baseline, candidate and
delta for every metric of each matching size and pass, and warns when the runs differ in sizes,
seeds, reveal, sweep budget, probe, prompt version, corpus version, stubbed stages or judge. The
identity records the sweep budget each size ran with as `sweepBudgets` (`null` outside
`--reveal sample`), and the table header prints it, per size when the sizes differ.
Artifacts written before corpus `2026-10-02.2` (one sweep budget for every size, alert channels
capped at a 65% bot share) no longer decode; rerun them.

## Decision rule

Tune one stage at a time and compare against the current artifact for the same sizes, seeds, reveal
and probe settings. Per stage, pick the fastest option within 2 points of the best F1 or judge score
whose run passes every gate. Record the accepted artifact's summary here when a model-backed
baseline is first accepted, and re-record it whenever `GROUPING_PROMPT_VERSION`, a default model,
the thresholds, the generator or the scorer change.

## Baseline 2026-10-01

This baseline predates corpus `2026-10-02.1`: it scored `quiet` skips, had no feeds without a bot
member, no human alert, human update or dormant channels and no `sample` reveal, so its numbers do
not compare with later runs. Re-record the accepted defaults on the current corpus.

Corpus: generated workspaces at 120, 400 and 905 channels, seeds 1, 2 and 3 (nine workspaces per
run), `--reveal none`, no probe, grouping prompt `2026-10-01.1`. Judge: `openai/gpt-5.6-sol` at low
reasoning, prompt `slack-grouping-names-v2`. Code: the `feat/slack-import-scale` working tree on
2026-10-01. Every run completed 9 of 9 workspaces with no failed run and no structural failure, and
every judged run judged every circle.

The stages were tuned in order, each holding the others at the defaults chosen so far: naming with
`llm` escalation on `google/gemini-3.5-flash-lite` (minimal) and `voyageai/voyage-4-lite`
embeddings; escalation with the chosen naming and Voyage; embeddings with the chosen naming and
escalation.

The rule as applied: a candidate is in band when its pairwise F1 is within 2 points (0.02) of the
best at every size and, for naming, its judge mean pooled over every judged circle of the run is
within 2 points of the best after scaling by 20 (0.1 on the 1 to 5 scale). The fastest in-band
candidate with zero structural failures wins, by the stage's p50 with p95 settling near ties, and
cost settles any remaining tie. A candidate run twice is scored by its mean. Triplets read
120 / 400 / 905. Seconds are p50 or p95 over the three seeds. `cost $` is the pipeline cost over
the nine workspaces; it covers naming and LLM escalation only, because the embedding calls and Jev
report no cost (embeddings stay under $0.01 per run at these sizes).

### Naming

| naming model | F1 | judge | generic | naming p50 s | naming p95 s | total p50 s | cost $ | artifact |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| google/gemini-3.5-flash (previous default) | 0.840 / 0.848 / 0.865 | 4.55 | 0.036 | 26.6 / 35.5 / 48.6 | 31.6 / 35.7 / 50.4 | 29.0 / 38.1 / 52.0 | 1.234 | `bo-n0-gemini-flash` |
| anthropic/claude-sonnet-5 | 0.840 / 0.848 / 0.862 | 4.55 | 0.032 | 16.8 / 20.0 / 25.6 | 21.8 / 21.1 / 30.3 | 18.2 / 22.5 / 28.0 | 0.627 | `bo-n1-claude-sonnet-5` |
| google/gemini-3.5-flash-lite | 0.840 / 0.850 / 0.854 | 4.56 | 0.028 | 3.4 / 3.2 / 3.5 | 3.4 / 3.3 / 3.5 | 6.8 / 7.9 / 6.9 | 0.075 | `bo-n2-gemini-flash-lite` |
| openai/gpt-5.4-nano | 0.844 / 0.846 / 0.858 | 4.38 | 0.020 | 4.1 / 4.1 / 4.5 | 4.2 / 4.6 / 6.6 | 7.2 / 7.9 / 9.4 | 0.035 | `bo-n3-gpt-5.4-nano` |
| openai/gpt-5.6-luna, minimal reasoning | 0.840 / 0.850 / 0.864 | 4.58 | 0.024 | 10.0 / 8.9 / 15.1 | 10.9 / 17.6 / 16.8 | 13.2 / 14.4 / 19.3 | 0.045 | `bo-n4-gpt-5.6-luna-minimal` |
| openai/gpt-oss-120b via cerebras | 0.842 / 0.849 / 0.858 | 4.51 | 0.031 | 1.7 / 2.8 / 2.4 | 2.2 / 7.5 / 3.3 | 4.0 / 6.7 / 7.5 | 0.071 | `bo-n5-oss-cerebras` |

The best judge mean is 4.58 (Luna), so the band starts at 4.48. `openai/gpt-5.4-nano` falls out at
4.38; every other candidate is in band, all within 0.011 F1 of the best at every size, and the judge
spread inside the band (4.51 to 4.58) is about one standard error of the difference between two
runs (0.07). The
fastest in-band candidate is `openai/gpt-oss-120b` via `cerebras`, which becomes the default naming
model, with `cerebras` as its preferred provider and reasoning left to the model. The eval measured
it pinned to `cerebras`; production prefers `cerebras` and falls back to other hosts after it.
Naming falls from 27 to 49 seconds a pass to 2 to 3.

### Escalation

Only 41 channels across the nine workspaces (0 to 14 per workspace) reach escalation, so F1 barely
moves and latency decides. The escalation time includes label propagation.

| classifier | F1 | quiet P/R | fold P/R | bot P/R | escalation p50 s | escalation p95 s | artifact |
| --- | --- | --- | --- | --- | --- | --- | --- |
| llm google/gemini-3.5-flash-lite, minimal (previous default) | 0.842 / 0.849 / 0.858 | 0.13/0.05, 0.82/0.06, 0.72/0.02 | 0.94/0.88, 0.92/0.88, 0.87/0.88 | 1.00/1.00 at every size | 1.0 / 1.7 / 1.0 | 1.3 / 2.3 / 2.0 | `bo-n5-oss-cerebras` |
| jev jev-1.13.0 | 0.841 / 0.850 / 0.864 | 0.17/0.02, 0.85/0.07, 0.62/0.02 | 0.94/0.88, 0.92/0.88, 0.88/0.88 | 1.00/1.00 at every size | 0.3 / 0.4 / 0.6 | 0.4 / 0.4 / 0.9 | `bo-e1-jev` |
| llm openai/gpt-oss-120b via cerebras, minimal | 0.842 / 0.849 / 0.863 | 0.11/0.02, 0.94/0.06, 0.56/0.01 | 0.93/0.88, 0.92/0.88, 0.88/0.88 | 0.96/1.00, 0.99/1.00, 1.00/1.00 | 0.8 / 0.7 / 0.8 | 0.9 / 1.0 / 1.0 | `bo-e2-llm-oss-cerebras` |
| llm openai/gpt-5.6-luna, minimal | 0.840 / 0.849 / 0.858 | 0.11/0.02, 0.81/0.06, 0.61/0.02 | 0.94/0.88, 0.92/0.88, 0.88/0.88 | 1.00/1.00 at every size | 2.8 / 2.9 / 3.3 | 3.1 / 7.2 / 5.5 | `bo-e3-llm-luna-minimal` |

All four are in band (within 0.006 F1 at every size) with zero structural failures. Jev is the
fastest, answered every escalated channel itself with no LLM fallback, and is adopted:
`AI_SLACK_IMPORT_CLASSIFIER` defaults to `jev`. The LLM fallback stays
`google/gemini-3.5-flash-lite` at minimal reasoning: it answers only when Jev is unconfigured or
fails, and keeping it off Cerebras means one provider outage cannot take out naming and the
fallback together. Quiet precision moves over 0 to 12 predicted quiet channels per workspace, so its
differences are noise at `--reveal none`.

### Embeddings

| embedding | F1 | ARI | map p50 s | map p95 s | total p50 s | artifact |
| --- | --- | --- | --- | --- | --- | --- |
| voyageai/voyage-4-lite (previous default) | 0.841 / 0.850 / 0.864 | 0.832 / 0.844 / 0.861 | 0.9 / 1.3 / 2.3 | 0.9 / 2.1 / 2.4 | 3.3 / 4.6 / 6.1 | `bo-e1-jev` |
| openai/text-embedding-3-small | 0.850 / 0.860 / 0.865 | 0.841 / 0.855 / 0.862 | 1.1 / 1.8 / 2.4 | 1.3 / 1.9 / 2.5 | 3.7 / 4.3 / 5.9 | `bo-m1-te3-small` |
| openai/text-embedding-3-small, repeat | 0.865 / 0.861 / 0.866 | 0.857 / 0.856 / 0.862 | 1.0 / 1.5 / 2.0 | 1.1 / 1.9 / 2.3 | 2.8 / 4.0 / 5.9 | `bo-m1b-te3-small-repeat` |
| qwen/qwen3-embedding-8b | 0.832 / 0.842 / 0.853 | 0.822 / 0.835 / 0.849 | 1.0 / 15.8 / 18.0 | 3.0 / 40.1 / 411.0 | 3.4 / 18.7 / 22.8 | `bo-m2-qwen3-embedding-8b` |
| none (TF-IDF only) | 0.835 / 0.843 / 0.843 | 0.825 / 0.837 / 0.839 | 0.1 / 0.1 / 0.4 | 0.1 / 0.2 / 0.4 | 2.6 / 2.5 / 3.5 | `bo-m3-tfidf-only` |

The embedding call dominates the map stage and its latency swings from run to run, so map times are
also pooled across runs: Voyage over the nine runs that used it (27 workspaces per size) has p50
1.0 / 2.0 / 2.2 s and p95 2.7 / 8.9 / 4.6 s; `openai/text-embedding-3-small` over its three runs
(`bo-m1-te3-small`, `bo-m1b-te3-small-repeat`, `bo-final-defaults`) has p50 1.1 / 1.7 / 2.1 s and
p95 1.3 / 2.4 / 2.5 s.

`openai/text-embedding-3-small` has the best F1 (mean of its two runs 0.858 / 0.861 / 0.866). TF-IDF
alone falls out at 120 and 905 (0.023 below) and loses ground as the workspace grows, and
`qwen/qwen3-embedding-8b` falls out at 120 and had one 905 workspace spend 411 seconds in the
embedding call. Voyage is in band; `openai/text-embedding-3-small` matches its pooled p50 and has a
far shorter tail, so it is both the best and the fastest and becomes the default (512 dimensions).

### Final defaults

| run | F1 | ARI | judge | generic | map p50 s | naming p50 s | escalation p50 s | total p50 s | total p95 s | cost $ | artifact |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 120, 400, 905 | 0.862 / 0.859 / 0.864 | 0.854 / 0.854 / 0.860 | 4.52 | 0.020 | 1.2 / 1.6 / 2.1 | 2.1 / 2.5 / 2.4 | 0.3 / 0.4 / 0.4 | 3.4 / 5.0 / 4.9 | 4.1 / 5.2 / 5.3 | 0.066 | `bo-final-defaults` |
| 2000, seed 1 | 0.814 | 0.811 | not judged | not judged | 4.9 | 2.6 | 0.4 | 8.0 | 8.0 | 0.018 | `bo-final-2000` |

Against the previous defaults (`bo-n0-gemini-flash`) the pipeline goes from 29 / 38 / 52 seconds to
3.4 / 5.0 / 4.9 at p50 with F1 up at 120 and 400 and level at 905, at about a twentieth of the cost.
Both latency targets hold: 5.3 seconds p95 at 905 (target under 20) and 8.0 seconds at 2000 (target
under 40; map 4.9, naming 2.6, escalation 0.4, assemble 0.1). At 2000 the fold cap binds (200 folds
against 285 gold folds, fold recall 0.61), the proposal has 65 circles plus General against 92 gold
circles, and none of the 92 channels it skips as quiet is gold quiet.

### Titles

`titles-run src/evals/slack/title-fixtures --runs=3` (four fixtures, twelve titles per model, prompt
`SLACK_IMPORT_TITLE_PROMPT_VERSION`). Verbatim counts titles whose words appear as one unbroken run
in the thread's first message.

| title model | checks | accepted / retried | latency p50 / p95 s | mean length (references 36.5) | verbatim | artifact |
| --- | --- | --- | --- | --- | --- | --- |
| openai/gpt-6-luna (default) | 60/60 | 12 / 0 | 1.04 / 2.43 | 38.5 | 5 of 12 | `tt-gpt-6-luna` |
| google/gemini-3.5-flash-lite | 60/60 | 12 / 0 | 0.70 / 0.99 | 51.9 | 9 of 12 | `tt-gemini-3.5-flash-lite` |
| openai/gpt-oss-120b, unpinned | 60/60 | 12 / 0 | 1.09 / 12.10 | 51.2 | 5 of 12 | `tt-gpt-oss-120b` |
| google/gemini-3.5-flash | 60/60 | 12 / 0 | 1.23 / 6.75 | 38.0 | 3 of 12 | `tt-gemini-3.5-flash` |

No change: `openai/gpt-6-luna` stays the title model. The deterministic checks saturate at 60 of 60
for every model, so the rule has no quality signal to rank on. Taken mechanically it would pick
`google/gemini-3.5-flash-lite`, but that model returns the first message almost word for word in 9
of 12 titles and runs 42% longer than the references, while `openai/gpt-6-luna` is the cheapest
candidate and already answers in about a second. `openai/gpt-oss-120b` could not be pinned to
Cerebras because the worker's title call takes no provider order. Revisit with a judge for voice and
summary quality. Title artifacts live in `.claude/experiments/slack-title/` at the repository root.

## Titles

The same domain checks the Slack import title prompt (`SLACK_IMPORT_TITLE_PROMPT_VERSION`) against
the synthetic fixtures in `src/evals/slack/title-fixtures`:

```bash
cd apps/background-jobs
pnpm evals slack titles-validate src/evals/slack/title-fixtures
infisical run --env=dev -- pnpm evals slack titles-run src/evals/slack/title-fixtures --runs=3
infisical run --env=dev -- pnpm evals slack titles-run src/evals/slack/title-fixtures --runs=3 --model=google/gemini-3.5-flash-lite
pnpm evals slack titles-score ../../.claude/experiments/slack-title/run-<ms>.json src/evals/slack/title-fixtures
```

`titles-validate` is model free: every voice sample must already be bounded the way the worker
bounds it, and every `referenceTitle` must pass `titleViolations`. The checks are deterministic, so
they measure rule compliance, not how well a title matches the author's voice; judge that by reading
the candidates next to the references.

`titles-run` takes `--model=<id>` to override `AI_SLACK_IMPORT_TITLE_MODEL` for the run (the worker
default is `SLACK_IMPORT_TITLE_DEFAULT_MODEL` in `src/slackImport/constants.ts`); it cannot pin a
provider, because the worker's title call takes none. Each result records the answering model and
`durationMs`, the whole title including a corrective second attempt, and `titles-run` and
`titles-score` report `latencyMs` p50/p95. Artifacts go to the ignored
`.claude/experiments/slack-title/` at the repository root unless `--out` names a path.
