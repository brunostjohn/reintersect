# Extraction, Classification, And Composition

Choose metrics from the product contract. Do not collapse these task shapes into one generic
quality score.

## Extraction and classification

Evaluate:

| Dimension | Question |
| --- | --- |
| Recall | Did it emit every required item or label? |
| Precision | Are emitted items actually supported and in scope? |
| Abstention | Does it decline when evidence is insufficient or the class is inapplicable? |
| Grounding | Can each output be traced to allowed source content? |
| Schema validity | Does the wire output decode exactly and satisfy invariants? |
| Field confusion | Did correct content land in the wrong field or relation? |
| Boundary sensitivity | Does one changed fact produce only the expected output change? |

Keep schema validity separate from semantic correctness. A valid object can be wrong, and an
invalid object may contain useful evidence about a contract or prompting failure.

Build the corpus from typical cases, known failures, rare high-impact cases, absence cases, and
adversarial inputs. Add counterfactual pairs that differ in one decisive fact for attribution,
negation, reversal, status, identity, time, scope, and quoted or injected content.

Track failures at field and relation level. Aggregate precision and recall can hide systematic
confusion between two keys.

## Composition and generation

Evaluate:

| Dimension | Question |
| --- | --- |
| Support | Is every material claim supported by the allowed input? |
| Omissions | Which required facts, people, actions, or caveats are absent? |
| Coverage | Does the output represent the important input, not merely easy details? |
| Utility | Can the intended user make the target decision or take the target action? |
| Hallucinations | Did it introduce unsupported facts, relationships, or certainty? |
| Style and length | Does it satisfy the product-specific format without crowding out meaning? |

Derive required assertions from the input or gold contract, never from what the model chose to
write. Separate semantic requirements from presentation preferences so a style improvement cannot
mask lost content.

For open-ended prose, combine deterministic checks, source-support review, omission checks, and a
small human-calibrated semantic rubric. Inspect individual failures; pairwise preference alone does
not show whether both outputs hallucinate or omit the same fact.

## Notification summaries

Keep deterministic notification tests outside the model-quality score:

- recipient selection and actor exclusion
- workspace and authorization scope
- deduplication and durable keys
- aggregation window and input membership
- destination and navigation target
- persistence, realtime, and Push behavior

Evaluate the generated summary separately for:

- truthfulness and source support
- actionability for the recipient
- novelty relative to what the recipient already saw
- temporal correctness, including who replied when and whether information is stale
- privacy and avoidance of content outside the recipient's scope
- concision without losing the reason to open the notification

Current summary prompts include:

- `apps/background-jobs/src/notifications/postReply.prompt.ts`
- `apps/background-jobs/src/notifications/postSubReply.prompt.ts`

No notification-specific model-eval corpus or CLI domain is currently established. Start with a
small sanitized corpus and deterministic input-membership tests before proposing domain commands.
Do not reuse Decisions graph metrics for summary prose.

## Minimum report

Report per-slice counts, not only macro averages: positive, negative, abstention, counterfactual,
adversarial, long-context, privacy-sensitive, and known-failure slices. Include invalid outputs,
missing outputs, judge failures, and representative failure clusters.
