# Notification Testing And Troubleshooting

Open this reference when registering, validating, or diagnosing a notification.

## Focused validation

- Test payload decoding, including invalid payloads.
- Test authorized recipients, actor exclusion, preferences, missing domain records, and empty
  recipient sets.
- Test the returned content and canonical read/delete keys.
- For durable definitions, test row persistence and the relevant read/delete-key consumer.
- For digests, test first and summarized paths plus stale-event cleanup.
- For ephemeral definitions, assert no durable row and validate stable IDs and recipient filtering.
- Run the owning background-jobs tests and typecheck through repository package scripts.
- Load `web-push` and run its focused coverage when delivery, display, click, or dismissal behavior
  changes.

## Registration

A definition is incomplete until imported and added to `apps/background-jobs/src/notificationsList.ts`.
The registry drives notification ID/payload types and worker resolution. Keep registration static
and searchable.

## Diagnose by boundary

1. Confirm the producer scheduled the expected notification ID and payload.
2. Confirm the registry resolves that ID.
3. Confirm schema decoding succeeds.
4. Confirm recipient selection returns the intended member IDs.
5. Confirm content construction succeeds.
6. Confirm durable persistence or intentional ephemeral fanout.
7. Confirm realtime publication.
8. If applicable, continue with the `web-push` delivery stages.

Evidence from a later boundary rules out generic explanations about earlier ones. Once a durable
row exists, investigate publication or client rendering rather than continuing to blame queue
scheduling.

## Failure handling

- Unknown job IDs are non-retryable registry/configuration failures.
- Definition failures remain visible to the worker retry boundary.
- Best-effort transport failure must not be widened into silent loss of durable creation.
- Log safe IDs and counts; never log Push endpoints, keys, private document content, or full
  serialized payloads.
