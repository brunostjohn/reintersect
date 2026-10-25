import type { MemoryScope } from "@reintersect/agent-memory";
import type { ConnectorMemoryEvent, ConnectorMemoryJobEvent } from "@reintersect/effect/schema";
import { FetchHttpClient } from "@effect/platform";
import { integrationProviderOfTarget } from "@reintersect/effect/schema";
import { Array, Clock, Effect, Match, Option } from "effect";
import {
  ExtractConnectorMemoriesDefinition,
  JOB_ID,
} from "#jobDefinitions/extractConnectorMemories";
import { connectorMemoryTargets } from "#jobs/connectorTargets";
import { implementJob } from "#lib/jobs/index";
import { installingOwner } from "#memory/connectorOwner";
import { removeConnectorResource, syncConnectorResources } from "#memory/connectorResources";
import { connectorRevisionExtracted } from "#memory/connectorRevision";
import { ConnectorScheduling } from "#memory/connectorScheduling";
import {
  buildConnectorMemorySource,
  connectorAppDescriptionEvent,
  connectorEventMachineWritten,
  connectorTargetScope,
  pullRequestEditAddedNoText,
} from "#memory/connectorSource";
import { memoryExtrasOn } from "#memory/extrasFlag";
import { withGithubReviewComments } from "#memory/githubReviewComments";
import { hydrateGranolaPointer } from "#memory/granolaNote";
import { connectorMemoryRoute } from "#memory/model";
import { runMemoryExtraction } from "#memory/runExtraction";

interface ResolveConnectorJobEventOptions {
  readonly event: ConnectorMemoryJobEvent;
  readonly organizationId: string;
}

const resolveConnectorJobEvent = ({ event, organizationId }: ResolveConnectorJobEventOptions) =>
  Match.value(event).pipe(
    Match.when({ _tag: "granolaNotePointer" }, (pointer) =>
      hydrateGranolaPointer({ organizationId, pointer }),
    ),
    Match.when({ _tag: "connectorResourceRemoved" }, (removal) =>
      removeConnectorResource({ event: removal, organizationId }).pipe(
        Effect.as(Option.none<ConnectorMemoryEvent>()),
      ),
    ),
    Match.orElse((resolved) => Effect.succeed(Option.some<ConnectorMemoryEvent>(resolved))),
  );

interface ExtractConnectorEventOptions {
  readonly connectorResourceId: string;
  readonly event: ConnectorMemoryEvent;
  readonly organizationId: string;
}

const extractConnectorEvent = Effect.fn("memory.extractConnectorMemories.extract")(function* ({
  connectorResourceId,
  event,
  organizationId,
}: ExtractConnectorEventOptions) {
  const resolved = yield* connectorMemoryTargets({ event, organizationId });

  if (Option.isNone(resolved)) {
    yield* Effect.logInfo("Skipped a connector event with no memory scope", {
      externalRef: event.externalRef,
      organizationId,
      provider: event.provider,
    });

    return Option.some(Array.empty<string>());
  }

  const { targets, workspaceLinked } = resolved.value;
  const target = Array.headNonEmpty(targets);
  const mirrorTo: ReadonlyArray<MemoryScope> = [
    ...Array.map(Array.tailNonEmpty(targets), (entry) =>
      connectorTargetScope(entry, organizationId),
    ),
    ...(workspaceLinked && target.kind !== "workspace"
      ? [connectorTargetScope({ kind: "workspace" }, organizationId)]
      : []),
  ];
  const mirror = Array.isNonEmptyReadonlyArray(mirrorTo)
    ? { from: connectorTargetScope(target, organizationId), to: mirrorTo }
    : undefined;

  const now = new Date(yield* Clock.currentTimeMillis);
  const built = yield* buildConnectorMemorySource({
    connectorResourceId,
    currentDate: now.toISOString().slice(0, 10),
    event,
    organizationId,
    target,
  });

  if (Array.every(built.source.newMessages, ({ context }) => context))
    return Option.none<ReadonlyArray<string>>();

  const owner = yield* Option.match(built.owner, {
    onSome: Effect.succeedSome,
    onNone: () =>
      installingOwner({
        organizationId,
        provider: integrationProviderOfTarget(event.provider),
      }).pipe(Effect.map(({ subject }) => subject)),
  });
  const route = yield* connectorMemoryRoute;
  const { memoryIds } = yield* runMemoryExtraction({
    advanceCursor: Effect.void,
    analytics: {
      codingConversation: false,
      insertId: `memory-extracted-connector-${event.externalRef}-${event.eventId}`,
      sourceKind: "connector",
      toolEvidenceChars: 0,
      toolEvidenceParts: 0,
      trigger: "connector",
      windowTruncated: built.truncated,
    },
    mirror,
    now,
    organizationId,
    owner,
    route,
    source: built.source,
  });

  return Option.some(memoryIds);
});

export const ExtractConnectorMemories = implementJob(ExtractConnectorMemoriesDefinition, {
  run: Effect.fn("jobs.extractConnectorMemories")(function* ({ event, organizationId }) {
    const scheduling = yield* ConnectorScheduling;

    const extrasOn = yield* memoryExtrasOn({ job: JOB_ID, organizationId });

    if (!extrasOn) return;

    const resolved = yield* resolveConnectorJobEvent({ event, organizationId }).pipe(
      Effect.provide(FetchHttpClient.layer),
    );

    if (Option.isNone(resolved)) return;

    const connectorEvent = resolved.value;

    const connectorResourceId = yield* syncConnectorResources({
      event: connectorEvent,
      organizationId,
    });

    if (connectorEvent.action === "closed") return;

    const extracted = yield* connectorRevisionExtracted({
      event: connectorEvent,
      organizationId,
    });

    if (extracted)
      return yield* Effect.logInfo("Skipped a connector revision that already produced memory", {
        eventId: connectorEvent.eventId,
        externalRef: connectorEvent.externalRef,
        organizationId,
        provider: connectorEvent.provider,
      });

    const enriched = yield* withGithubReviewComments({
      event: connectorEvent,
      organizationId,
    }).pipe(Effect.provide(FetchHttpClient.layer));

    if (connectorEventMachineWritten(enriched)) {
      yield* Effect.logInfo("Skipped a connector event written by a bot or app", {
        eventId: enriched.eventId,
        externalRef: enriched.externalRef,
        organizationId,
        provider: enriched.provider,
      });

      if (connectorAppDescriptionEvent(enriched))
        yield* scheduling.scheduleConnectorWriteBack({
          event: enriched,
          memoryIds: [],
          organizationId,
        });

      return;
    }

    if (pullRequestEditAddedNoText(enriched))
      return yield* Effect.logInfo("Skipped a pull request edit that added no text", {
        eventId: enriched.eventId,
        externalRef: enriched.externalRef,
        organizationId,
        provider: enriched.provider,
      });

    const extractedIds = yield* extractConnectorEvent({
      connectorResourceId,
      event: enriched,
      organizationId,
    });

    if (Option.isNone(extractedIds)) return;

    yield* scheduling.scheduleConnectorWriteBack({
      event: enriched,
      memoryIds: extractedIds.value,
      organizationId,
    });
  }),
});
