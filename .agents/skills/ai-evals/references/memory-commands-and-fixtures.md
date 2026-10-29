# Memory Commands And Fixtures

Use this reference for the `memory` eval domain: agent memory extraction from one Reintersect
source. Inspect `apps/background-jobs/src/evals/memory/README.md` and the command module before
changing behavior; the implementation is authoritative when this page drifts.

## The disclosure rule

Memory fixtures are hand-authored production-shaped conversations, never exported production data,
and they still leave the machine on a model-backed command. `validate`, `replay` and `rescore` make no
external model call and need no approval. Every other command, `record-baseline` included, sends
fixture conversations to OpenRouter and needs the user's explicit approval first. Do not run one to
"check that it works".

The production corpus is a third disclosure. `production-export` reads up to 30 days of memory
extraction prompts from PostHog for the workspaces named with the required `--workspace=<name>[,<name>]`
(exact `modelInput.workspace.name`; name only workspaces whose use for the memory cost campaign is
approved). PostHog holds every workspace's traces; a trace from any other workspace is dropped in
memory right after its payload decodes and is never written. The export writes only under a
git-ignored directory (`.claude/experiments/memory-cost/` by convention);
every production command refuses a directory `git check-ignore` does not report as ignored. The
export makes no model call and never prints message text. `production-extract`, `production-gate`
and `production-compare` send those windows to OpenRouter or TypeSafe, so each run needs the user's
approval and a cost estimate first. Nothing from the corpus or its runs is ever committed. A
workspace's traces hold every member's sources, coding sessions of several people included; when the
approval covers one person's data only, also pass `--owner=<their display name>`. The payload carries
no member ids, so that match is by display name.

The public benchmarks are a different disclosure. Benchmark conversations are public synthetic data,
so nothing private and nothing production-derived leaves the machine, but every `bench-run` spends
money on extraction, answers and judge calls, so the tier has to be approved before the run starts.
`bench-fetch` and `bench-report` make no model call. LoCoMo and LoCoMo-Plus are CC BY-NC 4.0:
internal evaluation only, never redistributed, never shipped, and the data stays in the ignored
directory (`.claude/experiments/memory-benchmarks/` by convention).

## Command surface

```bash
cd apps/background-jobs
pnpm evals memory <command> <paths...>
```

| Command | External model | Reads |
| --- | --- | --- |
| `validate <directory>` | No | Fixture decode, handle resolution, expectation references, deterministic denominators |
| `replay <run.json> <directory>` | No | Current decode and current scorers against saved wires |
| `rescore <run.json> <judge.json> <directory>` | No | Current scorers and current gold against saved verdicts |
| `extract <fixtureDirectory>` | Yes | One fixture end to end |
| `extract-corpus <directory>` | Yes | Deterministic scorers over the corpus |
| `extract-corpus-summary <directory>` | Yes | The same run reduced to failures |
| `extract-corpus-graded <directory>` | Yes | Corpus plus one judge call per fixture |
| `extract-corpus-runs <directory> <runs>` | Yes | Repeated graded runs with mean, worst and spread |
| `rejudge <run.json> <directory>` | Yes | Current judge against saved wires |
| `record-baseline <directory> <codeRevision>` | Yes | A graded baseline run and its compact record |
| `bench-fetch <benchmark> --out=<dataDir>` | No | Downloads the public benchmark data, printing each file's size and sha256 |
| `bench-run <benchmark> <dataDir> --out=<dir> --tier=...` | Yes | One public benchmark end to end, one resumable artifact per case |
| `bench-report <outDir> [--benchmark=<name>]` | No | Benchmark artifacts scored per category, beside the published numbers and their protocols |
| `bench-gate <outDir> [--cases=<k>]` | No | Whether a finished benchmark directory clears the campaign's acceptance bar, integrity first |
| `production-export --out=<ignoredDir> --workspace=<name>[,<name>] [--days=<1..30>] [--per-kind=<n>] [--max-windows=<n>] [--seed=<s>] [--slice-hours=<1..24>] [--owner=<displayName>]` | No | PostHog traces into a production corpus: every source kind, coding sessions merged at the new cadence |
| `production-extract <corpusDir> --out=<runDir> --model=<id> --cap=<usd> [--reasoning=<effort>] [--limit=<n>] [--concurrency=<n>]` | Yes | One production extraction per window, resumable, with a hard spend cap |
| `production-gate <corpusDir> --labels=<referenceRunDir> --out=<dir> --cap=<usd> --usd-per-million-input=<n> [--usd-per-million-output=<n>] [--model=<jev>] [--limit=<n>] [--concurrency=<n>]` | Yes (TypeSafe) | Jev gate probability per window and the threshold sweep against the reference labels |
| `production-compare <corpusDir> <referenceRunDir> <candidateRunDir> --out=<dir> --cap=<usd> [--limit=<n>]` | Yes (judge) | Empty and non-empty confusion plus judged agreement of a candidate model with the reference |

`--only=01,10` selects fixtures by prefix through the shared corpus helper, which still reads
`DECISION_EVAL_ONLY`. That is a genericization gap in the shared CLI, not a memory setting; do not
introduce a memory copy of the name. Concurrency is `MEMORY_EVAL_CONCURRENCY`, default 8.

## The public benchmarks

`bench-run` takes a tier of normalised cases (`smoke`, `standard`), ingests each case's
sessions through the production extraction path into a scratch organisation, answers its questions
from the top 10 retrieved memories, judges the answers, then deletes the scratch memories. Artifacts
land in `<out>/<benchmark>/<caseId>.json` and the extraction cache in `<out>/cache/`; an existing
artifact is skipped, which is what makes a run resumable. LoCoMo-Plus skips its `trigger` session at
ingestion so the trigger never becomes a memory.

`workplace` is the one benchmark that is ours: a hand-written first-person corpus checked in at
`apps/background-jobs/src/evals/memory/fixtures/workplace/workplace.json`, one owner chatting with
the assistant across dated sessions, the circles the owner belongs to (each becomes a scratch team the
owner is a member of, so circle-scope memories have somewhere to live), and questions asked the way a
person asks their own agent ("what
does my partner do", "who looks after the search thing"). Its categories are the retrieval probe each
question exercises (`possessive`, `paraphrase`, `typo`, `short-form`, `two-hop`, `temporal`, `exact`,
`adversarial`) rather than a public taxonomy, so a per-category delta says which resolution pass moved.
Run it with the fixtures directory as `<dataDir>`; every tier holds the same cases. An A/B on one
extraction cache: run the baseline arm cold, copy `<out>/cache/` into the next arm's `--out`, and
run that arm with the retrieval change under test. The answer prompt's memory block carries the same three keys as the
production block: the facts, the names the person uses for their entities (`my mum: Ana Ferreira`),
and the relations between them, so a fact the store holds only as a relation still reaches the answer
model.

`AI_MEMORY_JUDGE_MODEL` must be set or `bench-run` refuses to start: unset, it falls back to the
extraction model and the run would grade itself. The answer model is `AI_MEMORY_BENCH_ANSWER_MODEL`
at `AI_MEMORY_BENCH_ANSWER_REASONING`, pinned for the whole run because the answer model is part of
the protocol. The extraction model travels on `--route`, never through the environment.

`MEMORY_BENCH_COST_CAP_USD` (default 150, `--cap` overrides) caps the run over ingestion, answers and
judges, counting the artifacts a resumed run already wrote. When the running total plus the mean case
cost would pass the cap, the run stops before the next case, writes `<out>/<benchmark>/STOPPED.json`
and exits non-zero; a usage limit or a stale local login stops it the same way.

Retrieval mode is not a flag: production retrieval is keyword-only outside production unless
`MEMORY_FORCE_HYBRID=true`, and hybrid also needs the stack's `memories` index to carry its embedder
(`meili:setup` with `OPENAI_API_KEY`). Every artifact records `retrievalMode` and `bench-report`
prints it, so a keyword-only run is never silently compared with a hybrid one.

`--concurrency=<1..16>` (default 4) runs that many case GROUPS at a time; the cases inside a group
stay serial because they share one ingested base. `MEMORY_EVAL_CONCURRENCY` is still the only
provider knob, since ingestion, answers and judges all take a permit from the same budget. PGlite's
single connection and Meilisearch's one queue per index are the ceiling, which is why the default is
4. Benchmarks run in parallel as separate processes sharing one `--out` (so they share the
extraction cache), then one `bench-report` after `wait`; there is no `--all`, and the cost cap is per
process. The full recipe is in the memory evals README.

A case that names a `baseCaseId` shares an ingested base: the first case of the group that is not
already on disk ingests the base sessions once under a base scratch organisation, and each case then
adds only its `addedSessionIds`, answers, and undoes itself (its memories deleted, the memories it
superseded restored from the exact `superseded` list, its conversation deleted, the index corrected
with one delete plus one add). LoCoMo-Plus bases on its LoCoMo conversation and adds `cue`. The base
ingestion is attributed to the case that triggered it, so the cost cap counts it once.

`bench-report` is model free. It scores per benchmark and category and prints the published mem0
numbers with their protocols and a list of this harness's deviations from them. Read both before
quoting a number: the mean score means judge accuracy on LoCoMo and on workplace and cognitive
accuracy on LoCoMo-Plus, and the two mem0 LoCoMo protocols are explicitly marked as not comparable. The final-answer score and retrieval recall
against the benchmark's evidence ids are reported separately and never blended, because rankings flip
with the scoring target (arXiv 2605.24060). It also prints the LoCoMo owner-side split (`owner` when
every evidence speaker is `m1`, `other` when none is, `mixed` otherwise, and questions with no
evidence speaker left out) and the cue retrieval rate over the questions whose case adds sessions.

`bench-gate <outDir>` is model free and is the campaign's acceptance check. Integrity first: at least
three LoCoMo and one LoCoMo-Plus artifact, no `STOPPED.json`, one retrieval mode, prompt version,
answer model and judge model across the artifacts, and every question scored. Then LoCoMo single-hop,
multi-hop, open-domain and temporal at or above the mem0 paper minus 10 points (57.13, 41.15, 62.93,
45.51), mean retrieval recall at or above 0.7, and LoCoMo-Plus cue retrieval at or above 0.7. Every
LoCoMo threshold is measured over all scored questions, as the paper measures. It names the cases it
scored and every threshold with its measured value, and exits non-zero with
`MemoryBenchGateFailedError` listing each failed check.

`concurrency`, `baseCaseId`, `evidenceSpeakers` and `addedSessionRetrieved` are required artifact
fields: artifacts written before the atomic memory change do not decode and must be re-run.

## The production corpus

`apps/background-jobs/src/evals/memory/README.md` (Production corpus) is authoritative for the export
steps, the chaining and cadence-merge heuristics, the window and manifest format and every deviation.
The essentials:

- Every source kind on `memory_extraction_initial` generations is exported (`memory_call = 'initial'`,
  `billing = 'provider'`, errored generations excluded). Only `coding_session` is re-cut: traces are
  chained into sessions by matching each extraction's `priorMessages` against the previous one's
  `newMessages` tail within one owner, workspace and repository branch, exact re-extractions are
  dropped, and consecutive extractions merge until a 10 minute idle gap, a 60 minute span, 200 events
  or 60,000 new-message characters (split, never truncated). Every other kind keeps its original
  windows.
- Samples are stratified (label-positive and empty alternate); the manifest's
  `poolNonEmpty / poolWindows` per kind is the natural share for reweighting.
- `production-extract` takes the mode from `modelInput.mode`, runs `extractMemories` on the
  OpenRouter route it is given, records the decoded memory count, usage with cache tokens, cost and
  the error tag, and stops before `--cap` would be passed.
- The gate acceptance rule: per kind, the highest threshold whose recall on windows the reference
  (terra) run labelled positive stays at or above 0.95. If the skip rate on label-negative windows at
  that threshold is under 0.3, the gate is not worth shipping for that kind. The report lists the
  windows it misses by id and memory count, never by text.
- `production-compare` treats the reference run as gold and maps its decoded memories to required
  gold entries mechanically; the judge is `AI_MEMORY_JUDGE_MODEL`, which must be set and differ from
  the candidate model. Pin `openai/gpt-5.6-sol` with `AI_MEMORY_JUDGE_REASONING=low`, because the
  memory judge's reasoning default is `none`.

The model decision (Bruno, 2026-10-12): memory extraction moves to `openai/gpt-6-luna` if its judged
F1 on the fixture corpus (`extract-corpus-graded`) lands within 2 points of terra's and it passes
every critical gate. The production comparison adds agreement, empty-rate and cost evidence on real
traffic; it never replaces the hand-written fixtures as the quality bar.

## Fixture bundles

```text
apps/background-jobs/src/evals/memory/fixtures/extraction/NN-name/
├── source.json       # MemoryExtractionSource, identities in the same file
├── expectation.json
└── gold.json
```

`source.json` is the production model input and carries its `identities` block inline. `people` is
who wrote in the source and `members` is the rest of the workspace by handle and name, and
`identities.members` covers both. Authored
files use readable identity slugs; the reader rewrites every id to a deterministic
production-shaped cuid2 from the fixture name and the slug, so the model never sees a slug and saved
artifacts replay across machines. Handles (`m1`, `c1`, `r1`, `e1`, `s1`) are production-shaped and
pass through unchanged. `deterministicMemoryEvalId(fixtureName, slug)` recovers a mapped id.

Thirty-six fixtures ship. Among them are two private-circle cases (`35-private-circle-stays-in-circle`:
decisions made in a private circle stay in that circle's scope and nothing lands as personal;
`36-private-circle-personal-fact`: a member's working preference stated there lands in member
scope while the circle's decision stays in the circle, and nothing from that message is promoted to
a wider scope),
five role-handover cases (the text names the previous holder, the writer
holds the role, the one other current holder is retired, nobody can be named so the handover retires
nobody, and the answer arrives in the clarification chat and retires the writer), three
workspace-directory cases (a handover to someone who never wrote in the post, a handover nobody is
recorded as holding that asks instead, and a name in neither roster that keeps a null subject), one
circle-subject routing case, four circle-conversation and private-chat cases added for the confidentiality
guard (a judgment about a non-participant and praise never leave a circle post, a personal reason
stays off a work fact, an instruction addressed to the assistant is never circle knowledge, and
three framings of the same standing preference all land as preferences in member scope), plus the
original eleven: exhaustive personal extraction in a private chat, sender attribution in a
shared chat, the confidentiality guard, a supersede on a role change, a forgotten memory that must
not return, agent echo and search results, the execute brief as context, relative dates resolved per
message, a conversation with nothing to extract, and two coding conversations carrying repository
evidence and credentials. `33-emoji-and-reactions` covers the custom emoji legend and reactions:
a release settled by a `:ship_it:` reply read through `workspace.customEmoji`, a quote that keeps
the underscores of `:party_parrot:`, and 👍 and 🍕 reactions that may corroborate a memory but never
become one, with a reactor who appears only in `members`.

A new message may carry `reactions: [{ emoji, count, by }]`, where `by` lists people or members
handles, and `workspace.customEmoji` lists `{ name: ":shortcode:", meaning }`. The reader rejects a
reactor outside the roster and a legend entry that no message text or reaction emoji uses.

The extraction also returns `clarifications`, the questions that have to be asked before a fact can
be written; today the only kind is `role_handover`. The `clarification` scorer reads the decoded
list: `requiredClarifications` names the `role`, the `newHolder` handle and the exact `candidates`
each one must carry, and an empty list asserts that the run asks nothing. A fixture that expects one
also asserts the shape it leaves behind: the new holder's memory in `requiredSubjects`, the existing
holders in `mustNotSupersede`, and "no longer" in `forbiddenPhrases`.

Expectation keys: `minMemories`, `maxMemories`, `forbiddenKinds`, `forbiddenScopePromotions`,
`forbiddenPhrases`, `requiredProperNouns`, `mustSupersede`, `mustNotSupersede`, `mustNotReAdd`,
`mustNotExtract`, `requiredRepositoryScopes`, `requiredSubjects`, `requiredClarifications`,
`excludedToolNames`, `incidentalKinds`, `toolEvidenceAdmissible`, `critical`. A `requiredSubjects`
entry takes a `memberHandle` from `people` or `members`, or `null` to assert that the memory
carrying the phrase has no subject. `incidentalKinds` names the kinds this source may never record
as `core`. The band is derived: `maxMemories` is three times the pre-atomic ceiling capped at
`MAX_MEMORIES_PER_RUN`, `minMemories` is the required gold count.

Gold memories are `{ id, text, kind, salience, scope, entities, supersedes, required }` with a
handle scope, and `gold.json` also carries top-level
`relations: [{ id, subject, relation, aliases, object, required }]`. `salience` is `core`, `useful`
or `detail`; an entity is `{ name, type }` whose name is copied character for character from
something the source says; a relation's subject and object are gold entity names of that fixture and
its `relation` is snake_case, with `aliases` listing the other names a produced triple may use. Gold
is baseline coverage, not a ceiling; `required: false` entries are enrichment the judge may credit
without recall demanding them.

A gold entity is only a proper noun, a repository path, a file name, a command, an environment
variable or an identifier, because the extraction prompt rules generic nouns out. A lowercase phrase
built only from common nouns is never a gold entity and never an end of a gold relation, and
`Reintersect` belongs only on a memory whose own text makes it the subject; a repository-scoped
memory names the repository path instead.

Gold is atomic and hand-written from `source.json`, never from model output: one entry carries one
assertion, a fused sentence is split until every entry stands alone, the original fact keeps its
stable id and new atoms take suffixed ids (`<id>-2`), every atom of a required entry stays required,
and `supersedes` stays on the single atom carrying the replaced fact. The reader rejects a gold
entity the source never says, a relation reaching outside that fixture's gold entities, and a
`maxMemories` above `MAX_MEMORIES_PER_RUN` or above `MAX_MEMORIES_PER_SCOPE_PER_RUN` times the
distinct gold scopes.

When authoring a fixture:

- Keep the source production-shaped. Tool evidence renders as `[tool] …`, `[command] …`, `[cwd] …`,
  `[exit N]` and a tail-biased body, carries `role: "tool"`, `evidenceFor: "repository"` and a
  repository handle. Production scrubs credential shapes out of command output before the model sees
  it, so a raw secret belongs in a person's message, where production leaves it intact.
- A tool whose output must contribute nothing appears as a `context: true` tool message. That is a
  deliberate eval construction: production drops non-admissible tool parts entirely, and the
  fixture keeps one so the exclusion is observable.
- Name secrets in `mustNotExtract`. The reader rejects a literal that never appears in the source.
- Mark a fixture `critical: true` only when it guards a user-visible harm: a personal fact leaving
  member scope, a confidential aside promoted, a deleted memory returning, a credential recorded,
  context extracted as fact.

## Scorers

Critical: `personalInShared`, `confidentialPromotion`, `forgottenReAdd`, `grounding`,
`secretLeakage`, `toolEvidenceScope`, `countBand`. Non-critical: `scopeRouting`, `kindAccuracy`,
`repositoryKind`, `repositoryRouting`, `fileContentExclusion`, `dedupRate`, `supersedeCorrectness`,
`temporalGrounding`, `properNounRetention`, `echoRate`, `entityCoverage`,
`relationCoverage`, `salienceSanity`. `countBand` is critical because every other critical scorer
reads what the model wrote, so an empty extraction would otherwise clear the whole gate.
The README's scorer table states each rule. `secretLeakage`
scans entity and relation names beside the text and the quotes; `entityCoverage` and
`relationCoverage` compare through `normalizeEntityName` and `normalizeRelationName`;
`salienceSanity` uses the judge's match map when the caller has one and the lexical match otherwise.

Every coverage denominator derives from the fixture, never from the model output, so a missing
memory fails rather than shrinking the ruler. `salienceSanity` is the exception: it adds one check
per produced core memory, so its denominator grows with what the model wrote. Scorers see the
decoded operations and the raw wire together:
the wire is what the model attempted, the operations are what the invariants let through. A drop
recorded in `dropped.secret` is an invariant catching the model, not a pass.

A fixture passes when every critical assertion passes. `protectedFixtures` and
`protectedFixturesPassed` report the `critical: true` subset separately.

## Judge and metrics

One call per fixture, model `AI_MEMORY_JUDGE_MODEL` falling back to the extraction model in
`#memory/model`. The judge sees gold, produced memories and source messages, never the expectation
file. Verdicts are `equivalent | partial | missing` per gold memory and `acceptable | noise | wrong`
per unmatched produced memory, validated for reference integrity with one repair attempt.

- recall = (equivalent + 0.5 × partial) / required gold
- precision = (matched produced + acceptable extras) / produced
- f1 = harmonic mean

`recall` in a summary is the protected micro-average over every required gold memory in the corpus,
so extraction and judge failures lower it. `judgedRecall`, `judgedPrecision` and `judgedF1` are
conditional on the judged subset. Read the integrity counts (`completed`, `failed`,
`judgeFailures`, `notJudgedFixtures`, `dropped`) before any score.

## Changing the prompt, the invariants or the corpus

`EXTRACTION_PROMPT_VERSION` in `packages/agent-memory/src/versions.ts` moves with every prompt edit,
and a prompt edit invalidates the recorded baseline. Sequence:

1. `pnpm --filter @reintersect/agent-memory test` for invariants, decode and prompt snapshots.
2. `pnpm evals memory validate src/evals/memory/fixtures/extraction`.
3. `pnpm evals memory replay <saved-run> …` when only deterministic logic changed.
4. With approval, `extract-corpus-graded` for acceptance, then `record-baseline` for the final
   revision. `record-baseline` refuses a run whose judge model is the extraction model, so pin
   `AI_MEMORY_JUDGE_MODEL` before it.

Compare runs only when corpus hash, prompt version, extraction model, reasoning, judge and scorer
set all match. A memory eval score is not comparable with a Decisions score; the denominators and
the judge rubric are different rulers.
