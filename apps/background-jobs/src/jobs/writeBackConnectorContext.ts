import type { ConnectorMemoryEvent, ConnectorProvider } from "@reintersect/effect/schema";
import type { WriteBackTrigger } from "#memory/connectorScheduling";
import type { WriteBackItem } from "#memory/writeBackContext";
import { FetchHttpClient } from "@effect/platform";
import { PrismaService } from "@reintersect/database";
import { integrationProviderOfTarget } from "@reintersect/effect/schema";
import { AnalyticsService, RedisClientService } from "@reintersect/effect/services";
import { Array, Duration, Effect, Match, Option, Schema } from "effect";
import { createJob } from "#lib/jobs/index";
import { installingOwner } from "#memory/connectorOwner";
import {
  connectorResourceGone,
  connectorResourceProvider,
  connectorResourceState,
  upsertConnectorResource,
} from "#memory/connectorResources";
import { WriteBackTriggerSchema } from "#memory/connectorScheduling";
import { memoryExtrasOn } from "#memory/extrasFlag";
import { renderWriteBackComment, writeBackContentHash } from "#memory/writeBackComment";
import { writeBackContext } from "#memory/writeBackContext";
import { writeBackTitlePrefix } from "#memory/writeBackEmoji";
import { writeBackLinkedTeamIds } from "#memory/writeBackGate";
import { writeBackMentions } from "#memory/writeBackMentions";
import { editWriteBackComment, postWriteBackComment } from "#memory/writeBackProvider";
import { writeBackResourceEvent } from "#memory/writeBackResource";

const JOB_ID = "write-back-connector-context";
const MUTEX_WAIT = Duration.seconds(20);
const FINISHED_STATES = ["closed", "merged"];

const writeBackTargetKind = Match.type<ConnectorProvider>().pipe(
  Match.when("github", () => "pull_request" as const),
  Match.whenOr("granola", "linear", () => "issue" as const),
  Match.exhaustive,
);

const writeBackTriggerName = Match.type<WriteBackTrigger>().pipe(
  Match.tag("postLink", () => "post_link" as const),
  Match.tag("providerEvent", () => "provider_event" as const),
  Match.exhaustive,
);

const writeBackTriggerRef = Match.type<WriteBackTrigger>().pipe(
  Match.tag("postLink", ({ externalRef }) => externalRef),
  Match.tag("providerEvent", ({ event }) => event.externalRef),
  Match.exhaustive,
);

const stateFinished = (state: Option.Option<string>) =>
  Option.exists(state, (value) => Array.contains(FINISHED_STATES, value));

interface WriteBackTarget {
  readonly event: ConnectorMemoryEvent;
  readonly finished: boolean;
}

interface ResolveWriteBackTargetOptions {
  readonly organizationId: string;
  readonly trigger: WriteBackTrigger;
}

const resolveWriteBackTarget = ({ organizationId, trigger }: ResolveWriteBackTargetOptions) =>
  Match.value(trigger).pipe(
    Match.tag("providerEvent", ({ event }) =>
      Effect.succeed<WriteBackTarget>({
        event,
        finished: stateFinished(connectorResourceState(event)),
      }),
    ),
    Match.tag("postLink", ({ externalRef, provider }) =>
      writeBackResourceEvent({ externalRef, organizationId, provider }).pipe(
        Effect.map(({ event, state }) => ({ event, finished: stateFinished(state) })),
      ),
    ),
    Match.exhaustive,
  );

interface PublishWriteBackOptions {
  readonly body: string;
  readonly contentHash: string;
  readonly event: ConnectorMemoryEvent;
  readonly finished: boolean;
  readonly organizationId: string;
}

const publishWriteBack = Effect.fn("memory.writeBack.publish")(function* ({
  body,
  contentHash,
  event,
  finished,
  organizationId,
}: PublishWriteBackOptions) {
  const db = yield* PrismaService;

  const provider = connectorResourceProvider(event);
  const existing = yield* db.connectorWriteBack
    .findUnique({
      where: {
        organizationId_provider_externalRef: {
          organizationId,
          provider,
          externalRef: event.externalRef,
        },
      },
      select: { id: true, commentId: true, contentHash: true },
    })
    .pipe(Effect.map(Option.fromNullable));

  if (Option.isSome(existing) && existing.value.contentHash === contentHash) {
    return Option.none<boolean>();
  }

  if (Option.isNone(existing) && finished) return Option.none<boolean>();

  yield* Option.match(existing, {
    onSome: (row) =>
      editWriteBackComment({ body, commentId: row.commentId, event, organizationId }).pipe(
        Effect.flatMap(({ url }) =>
          db.connectorWriteBack.update({
            where: { id: row.id },
            data: { commentUrl: url, contentHash },
          }),
        ),
      ),
    onNone: () =>
      postWriteBackComment({ body, event, organizationId }).pipe(
        Effect.flatMap(({ id, url }) =>
          db.connectorWriteBack.create({
            data: {
              organizationId,
              provider,
              externalRef: event.externalRef,
              commentId: id,
              commentUrl: url,
              contentHash,
            },
          }),
        ),
      ),
  });

  return Option.some(Option.isSome(existing));
});

interface BindWriteBackResourcesOptions {
  readonly event: ConnectorMemoryEvent;
  readonly items: ReadonlyArray<WriteBackItem>;
  readonly organizationId: string;
}

const bindWriteBackResources = Effect.fn("memory.writeBack.bind")(function* ({
  event,
  items,
  organizationId,
}: BindWriteBackResourcesOptions) {
  const db = yield* PrismaService;

  yield* upsertConnectorResource({ event, organizationId });

  yield* Effect.forEach(
    items,
    ({ postId }) =>
      db.postResource.upsert({
        where: { postId_externalRef: { postId, externalRef: event.externalRef } },
        create: {
          organizationId,
          postId,
          provider: connectorResourceProvider(event),
          externalRef: event.externalRef,
          boundBy: "write_back",
        },
        update: {},
      }),
    { discard: true },
  );
});

interface CaptureWriteBackOptions {
  readonly contextCount: number;
  readonly edited: boolean;
  readonly event: ConnectorMemoryEvent;
  readonly mentionedCount: number;
  readonly organizationId: string;
  readonly trigger: WriteBackTrigger;
}

const captureWriteBack = Effect.fn("memory.writeBack.capture")(function* ({
  contextCount,
  edited,
  event,
  mentionedCount,
  organizationId,
  trigger,
}: CaptureWriteBackOptions) {
  const analytics = yield* AnalyticsService;

  const { subject: owner } = yield* installingOwner({
    organizationId,
    provider: integrationProviderOfTarget(event.provider),
  });

  yield* Option.match(owner, {
    onNone: () => Effect.void,
    onSome: ({ memberId, orgId, userId }) =>
      analytics.forSubject({ memberId, orgId, userId }).capture("connector_write_back_posted", {
        provider: event.provider,
        target_kind: writeBackTargetKind(event.provider),
        context_count: contextCount,
        mentioned_count: mentionedCount,
        trigger: writeBackTriggerName(trigger),
        edited,
      }),
  });
});

interface WriteBackEventOptions extends WriteBackTarget {
  readonly linkedTeamIds: ReadonlyArray<string>;
  readonly memoryIds: ReadonlyArray<string>;
  readonly organizationId: string;
  readonly trigger: WriteBackTrigger;
}

const writeBackEvent = Effect.fn("memory.writeBack.event")(function* ({
  event,
  finished,
  linkedTeamIds,
  memoryIds,
  organizationId,
  trigger,
}: WriteBackEventOptions) {
  const context = yield* writeBackContext({
    externalRef: event.externalRef,
    linkedTeamIds,
    memoryIds,
    organizationId,
  });
  const mentions = yield* writeBackMentions({
    externalRef: event.externalRef,
    linkedTeamIds,
    organizationId,
  });
  const mentionedPostIds = Array.filterMap(mentions, ({ postId }) => Option.fromNullable(postId));
  const items = Array.filter(
    context,
    ({ kind, postId }) => kind === "decision" || !Array.contains(mentionedPostIds, postId),
  );

  if (Array.isEmptyReadonlyArray(items) && Array.isEmptyReadonlyArray(mentions)) return;

  const titlePrefix = yield* writeBackTitlePrefix({ event, organizationId });

  const body = renderWriteBackComment({ items, mentions, titlePrefix });
  const published = yield* publishWriteBack({
    body,
    contentHash: writeBackContentHash(body),
    event,
    finished,
    organizationId,
  });

  if (Option.isNone(published)) return;

  yield* bindWriteBackResources({ event, items, organizationId });
  yield* captureWriteBack({
    contextCount: items.length,
    edited: published.value,
    event,
    mentionedCount: mentions.length,
    organizationId,
    trigger,
  });
});

export const WriteBackConnectorContext = createJob({
  id: JOB_ID,
  payload: Schema.Struct({
    organizationId: Schema.String,
    trigger: WriteBackTriggerSchema,
    memoryIds: Schema.Array(Schema.String),
  }),
  concurrency: 2,
  run: Effect.fn("jobs.writeBackConnectorContext")(function* ({
    memoryIds,
    organizationId,
    trigger,
  }) {
    const redis = yield* RedisClientService;

    const extrasOn = yield* memoryExtrasOn({ job: JOB_ID, organizationId });

    if (!extrasOn) return;

    const externalRef = writeBackTriggerRef(trigger);

    if (yield* connectorResourceGone({ externalRef, organizationId })) {
      return yield* Effect.logInfo(
        "Skipped a write-back for a connector item its provider no longer serves",
        { externalRef, organizationId },
      );
    }

    const mutex = redis.synchronizedMutex(`write-back::${organizationId}::${externalRef}`);

    yield* Effect.scoped(
      Effect.gen(function* () {
        const locked = yield* mutex.awaitLock.pipe(
          Effect.timeout(MUTEX_WAIT),
          Effect.as(true),
          Effect.catchTag("TimeoutException", () => Effect.succeed(false)),
        );

        if (!locked) {
          return yield* Effect.logInfo("Another run is already writing this connector comment", {
            externalRef,
            organizationId,
          });
        }

        const target = yield* resolveWriteBackTarget({ organizationId, trigger });
        const linkedTeamIds = yield* writeBackLinkedTeamIds({
          event: target.event,
          organizationId,
        });

        if (Array.isEmptyReadonlyArray(linkedTeamIds)) return;

        yield* writeBackEvent({ ...target, linkedTeamIds, memoryIds, organizationId, trigger });
      }),
    ).pipe(
      Effect.provide(FetchHttpClient.layer),
      Effect.catchTag("WriteBackSkippedError", (error) =>
        Effect.logInfo("Skipped a connector write-back", {
          externalRef,
          organizationId,
          reason: error.reason,
        }),
      ),
    );
  }),
});
