import type { ConnectorResourceProviderValue } from "@reintersect/effect/schema";
import {
  integrationToolkitSlug,
  isIntegrationProvider,
  isWriteBackProvider,
} from "@reintersect/effect/schema";
import { Array, Effect, Option } from "effect";
import { ConnectorScheduling } from "#memory/connectorScheduling";

export interface BoundResourceRef {
  readonly externalRef: string;
  readonly provider: ConnectorResourceProviderValue;
}

export interface ScheduleMentionWriteBacksOptions {
  readonly changed: ReadonlyArray<BoundResourceRef>;
  readonly organizationId: string;
}

export const scheduleMentionWriteBacks = Effect.fn("memory.mentionWriteBacks.schedule")(function* ({
  changed,
  organizationId,
}: ScheduleMentionWriteBacksOptions) {
  const scheduling = yield* ConnectorScheduling;

  yield* Effect.forEach(
    Array.filterMap(changed, ({ externalRef, provider }) =>
      Option.liftPredicate(provider, isIntegrationProvider).pipe(
        Option.filter(isWriteBackProvider),
        Option.map((integration) => ({ externalRef, provider: integration })),
      ),
    ),
    ({ externalRef, provider }) =>
      scheduling
        .scheduleResourceWriteBack({
          externalRef,
          organizationId,
          provider: integrationToolkitSlug(provider),
        })
        .pipe(
          Effect.catchAll((cause) =>
            Effect.logWarning("Could not schedule the mention write-back", {
              cause,
              externalRef,
              organizationId,
            }),
          ),
        ),
    { discard: true },
  );
});
