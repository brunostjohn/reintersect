# Decisions evaluations

The Decisions evaluator is split by responsibility:

- `commands` maps CLI commands to workflows and compact output shapes.
- `composition` scores and runs composition-only corpora, including standalone checks.
- `extraction` loads fixture bundles, applies deterministic assertions, and runs extraction corpora.
- `graph` owns semantic matching, gold schemas, graph integrity, and graph scoring.
- `runs` owns profiles, shared model-call budgets, pipelining, and multi-run aggregation.
- `artifacts` replays, rejudges, and rescores saved run artifacts without hiding stale data.
- `pipeline` evaluates one extraction/composition/render sequence.
- `fixtures` contains runnable examples, the frozen composition corpus, and the bundled extraction corpus.

Modules import their concrete owner directly through `#evals/decisions/...`; there are no barrel
exports or legacy path aliases. Workflow and interpretation guidance lives in the repository's
`ai-evals` skill's Decisions references.
