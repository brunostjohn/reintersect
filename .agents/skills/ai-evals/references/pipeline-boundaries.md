# Pipeline Boundaries

Split a model task only when the boundary creates a clearer contract or a measurable reliability
advantage. More stages add serialization latency, token duplication, boundary loss, and more places
to fail.

## Evidence for a split

A split is promising when several of these are true:

- stages require materially different inputs, tools, or output contracts
- each stage has a coherent success criterion and can be evaluated independently
- an intermediate is useful, inspectable, and stable enough to version
- one stage must preserve evidence while another transforms presentation
- different models or reasoning levels are justified by different difficulty
- a stage can be cached, replayed, or repaired without rerunning the whole pipeline
- current failures cluster at a boundary that one prompt cannot express cleanly

Do not split merely because a prompt is long, stages sound architecturally tidy, or independent
metrics have not been designed.

## Oracle-intermediate experiment

Create a representative gold intermediate and run the downstream stage with it. Then compare the
same downstream stage using the generated intermediate.

| Gold intermediate | Generated intermediate | Conclusion |
| --- | --- | --- |
| Downstream fails | Downstream fails | Splitting will not solve the downstream task. Fix stage two, its context, contract, or ruler. |
| Downstream succeeds | Downstream fails | Stage one or the boundary is the bottleneck. Inspect omissions, corruption, naming, and contract mismatch. |
| Downstream succeeds | Downstream succeeds | The controlled boundary works. End-to-end failures are elsewhere; splitting still needs a cost and reliability case. |
| Downstream fails | Downstream succeeds | The oracle or evaluation is inconsistent. Do not decide architecture until it is corrected. |

The gold intermediate must be attainable from the real upstream input. An oracle containing hidden
knowledge only proves that stage two can use extra information.

## Required evaluation

For every proposed split, evaluate:

1. stage one against its local contract
2. stage two with gold intermediates
3. stage two with generated intermediates
4. the complete end-to-end product output
5. information preservation across the boundary
6. failure recovery for each stage

Keep stage-local results and end-to-end results separate. A locally good intermediate can still
reduce product utility, and a good final answer can hide an unreliable stage.

## Resource and reliability accounting

Compare the unsplit and split designs on:

- total model calls, including judges, repairs, and retries
- input, cached-input, output, and reasoning tokens
- provider-reported cost
- end-to-end and stage-local latency, including tail latency
- invalid-output and infrastructure failure rates
- probability of full pipeline success
- cacheability and rerun scope

Serial reliability compounds. If two required stages succeed independently 98 percent of the time,
the nominal end-to-end success rate is about 96 percent before repair. Use observed conditional
rates when failures are correlated.

## Repair and retry

- Repair only a contract the caller can validate.
- Limit attempts and record which output was selected.
- Keep semantic repair distinct from transport retry.
- Retry only failures classified as transient; use bounded backoff with jitter.
- Measure the extra calls, tokens, cost, latency, and changed failure distribution.
- If repair routinely performs the real task, redesign the original stage or contract.
