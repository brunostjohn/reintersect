import type { JSONContent } from "@tiptap/core";
import type { AppStreamDocumentType, AppStreamEvent } from "./types";
import { createId } from "@paralleldrive/cuid2";
import { PrismaService } from "@reintersect/database";
import { writeAppStreamLogEntries } from "@reintersect/database/appStreamLog";
import { recordConversationReply } from "@reintersect/database/circleChat/prisma";
import { Prisma } from "@reintersect/database/generatedClient";
import {
  adjustPostCounts,
  advanceTeamHead,
  appStreamActivity,
  appStreamActivitySelect,
  recordAppStreamEvent,
  teamHead,
  teamHeadSelect,
} from "@reintersect/database/turnState";
import { clampSortPath, createUlid, decodeUlidTime } from "@reintersect/database/ulid";
import { plainTitleDocument } from "@reintersect/tiptap/server";
import { Array, Clock, Duration, Effect, Option, Order, pipe } from "effect";
import { prepareStreamDocument } from "./document";
import { AppStreamNotFoundError, AppStreamRevokedError } from "./errors";
import { ensureStreamPersona } from "./persona";
import { conversationTitle, documentType, firstText } from "./title";

export interface IngestAppStreamEventOptions {
  readonly stream: { readonly id: string; readonly teamId: string };
  readonly event: AppStreamEvent;
}

interface PreparedDocument {
  readonly type: AppStreamDocumentType;
  readonly content: JSONContent;
}

interface IngestLockedOptions extends IngestAppStreamEventOptions {
  readonly prepared: PreparedDocument;
}

interface AppendToThreadOptions {
  readonly post: {
    readonly id: string;
    readonly promotedAt: Date | null;
    readonly engagedAt: Date | null;
    readonly lastAppActivityAt: Date | null;
  };
  readonly teamId: string;
  readonly actorId: string;
  readonly content: JSONContent;
  readonly eventId: string;
  readonly createdAt: Date;
}

const THREAD_SELECT = {
  id: true,
  promotedAt: true,
  engagedAt: true,
  lastAppActivityAt: true,
} as const;

const APP_ACTIVITY_REORDER_INTERVAL = Duration.minutes(1);

export class AppStreamIngest extends Effect.Service<AppStreamIngest>()("AppStreamIngest", {
  dependencies: [PrismaService.Default],

  effect: Effect.gen(function* () {
    const db = yield* PrismaService;

    const withDb = Effect.provideService(PrismaService, db);

    const findThread = (appStreamId: string, threadKey: Option.Option<string>) =>
      Effect.transposeMapOption(threadKey, (appThreadKey) =>
        db.teamMessageBoardPost.findUnique({
          where: { appStreamId_appThreadKey: { appStreamId, appThreadKey } },
          select: THREAD_SELECT,
        }),
      ).pipe(Effect.map(Option.flatMap(Option.fromNullable)));

    const lockThread = Effect.fn("appStreams.lockThread")(function* (
      appStreamId: string,
      threadKey: Option.Option<string>,
    ) {
      const found = yield* findThread(appStreamId, threadKey);

      if (Option.isNone(found)) return found;

      yield* db.$queryRaw(
        Prisma.sql`SELECT "id" FROM "TeamMessageBoardPost" WHERE "id" = ${found.value.id} FOR UPDATE`,
      );

      return yield* findThread(appStreamId, threadKey);
    });

    const appendToThread = Effect.fn("appStreams.appendToThread")(function* ({
      post,
      teamId,
      actorId,
      content,
      eventId,
      createdAt,
    }: AppendToThreadOptions) {
      const commentId = createId();
      const promoted = post.promotedAt !== null;
      const engaged = post.engagedAt !== null;

      yield* db.teamMessageBoardPostComment.create({
        data: {
          id: commentId,
          postId: post.id,
          teamId,
          authorId: actorId,
          content,
          repliesToId: null,
          createdAt,
          updatedAt: createdAt,
        },
      });
      yield* db.teamMessageBoardPostEvent.create({
        data: {
          id: eventId,
          kind: "reply",
          rootPostId: post.id,
          parentId: null,
          sortPath: eventId,
          replyId: commentId,
        },
      });
      yield* adjustPostCounts({
        postId: post.id,
        commentDelta: 1,
        eventDelta: 1,
        appEventDelta: 1,
        activityAt: createdAt,
      }).pipe(withDb);
      yield* db.teamMessageBoardPost
        .update({ where: { id: post.id }, data: { lastAppActivityAt: createdAt } })
        .pipe(
          Effect.when(() =>
            Option.match(Option.fromNullable(post.lastAppActivityAt), {
              onNone: () => true,
              onSome: (stored) =>
                createdAt.getTime() - stored.getTime() >=
                Duration.toMillis(APP_ACTIVITY_REORDER_INTERVAL),
            }),
          ),
        );

      yield* Effect.all([
        db.teamMessageBoardActivity.create({
          data: {
            id: eventId,
            createdAt,
            teamId,
            postId: post.id,
            replyId: commentId,
            actorId,
          },
        }),
        db.teamMessageBoardEvent.updateMany({
          where: {
            postId: post.id,
            OR: [{ activitySortPath: null }, { activitySortPath: { lt: eventId } }],
          },
          data: { activitySortPath: eventId },
        }),
        advanceTeamHead({ teamId, activityId: eventId }).pipe(withDb),
      ]).pipe(Effect.when(() => promoted));
      yield* recordConversationReply({
        postId: post.id,
        teamId,
        authorActorId: actorId,
        createdAt,
      }).pipe(withDb);

      return {
        postId: post.id,
        commentId: Option.some(commentId),
        created: false,
        promoted,
        engaged,
      };
    });

    const ingestLocked = Effect.fn("appStreams.ingestLocked")(function* ({
      stream,
      event,
      prepared,
    }: IngestLockedOptions) {
      yield* db.$queryRaw(
        Prisma.sql`SELECT "id" FROM "Team" WHERE "id" = ${stream.teamId} FOR UPDATE`,
      );
      yield* db.$queryRaw(
        Prisma.sql`SELECT "id" FROM "AppStream" WHERE "id" = ${stream.id} FOR UPDATE`,
      );

      const appStream = yield* db.appStream
        .findUnique({
          where: { id: stream.id },
          select: {
            name: true,
            revokedAt: true,
            ...appStreamActivitySelect,
            team: { select: teamHeadSelect },
          },
        })
        .pipe(
          Effect.andThen(Option.fromNullable),
          Effect.catchTag("NoSuchElementException", () => new AppStreamNotFoundError()),
        );

      if (appStream.revokedAt !== null) return yield* new AppStreamRevokedError();

      const thread = yield* lockThread(stream.id, event.threadKey);
      const type = documentType(thread);
      const content = yield* Effect.if(type === prepared.type, {
        onTrue: () => Effect.succeed(prepared.content),
        onFalse: () => prepareStreamDocument({ body: event.body, type }),
      });
      const actor = yield* ensureStreamPersona(stream.id, event.persona).pipe(withDb);
      const lastPostEvent = yield* Option.match(thread, {
        onNone: () => Effect.succeed(null),
        onSome: (post) =>
          db.teamMessageBoardPostEvent.findFirst({
            where: { rootPostId: post.id },
            orderBy: { sortPath: "desc" },
            select: { sortPath: true },
          }),
      });
      const lastLogEntry = yield* db.appStreamLogEntry.findFirst({
        where: { teamId: stream.teamId },
        orderBy: { id: "desc" },
        select: { id: true },
      });
      const clockMs = yield* Clock.currentTimeMillis;

      const nowMs = pipe(
        Option.fromNullable(appStreamActivity(appStream).lastEventAt),
        Option.map((lastEventAt) => lastEventAt.getTime() + 1),
        Option.match({
          onNone: () => clockMs,
          onSome: (afterLastEvent) => Order.max(Order.number)(clockMs, afterLastEvent),
        }),
      );
      const lastSortPath = pipe(
        [
          teamHead(appStream.team).latestActivityId,
          lastPostEvent?.sortPath ?? null,
          lastLogEntry?.id ?? null,
        ],
        Array.filterMap(Option.fromNullable),
        Array.match({ onEmpty: () => null, onNonEmpty: Array.max(Order.string) }),
      );
      const eventId = clampSortPath({ candidate: createUlid(nowMs), lastSortPath, nowMs });
      const createdAt = new Date(decodeUlidTime(eventId));

      const written = yield* Option.match(thread, {
        onNone: () => {
          const title = conversationTitle({ event, content, streamName: appStream.name });
          const titleDocument = plainTitleDocument(title);

          return db.teamMessageBoardPost
            .create({
              data: {
                id: createId(),
                title: titleDocument,
                content,
                teamId: stream.teamId,
                authorId: actor.id,
                appStreamId: stream.id,
                appThreadKey: Option.getOrNull(event.threadKey),
                aiGeneratedTitle: Option.getOrElse(firstText(titleDocument), () => title),
                aiGeneratedSummary: null,
                createdAt,
                updatedAt: createdAt,
                lastAppActivityAt: createdAt,
                seeded: false,
                counts: {
                  create: {
                    commentCount: 0,
                    eventCount: 0,
                    appEventCount: 1,
                    updatedAt: createdAt,
                    lastAppEventAt: createdAt,
                  },
                },
              },
              select: { id: true },
            })
            .pipe(
              Effect.map((post) => ({
                postId: post.id,
                commentId: Option.none<string>(),
                created: true,
                promoted: false,
                engaged: false,
              })),
            );
        },
        onSome: (post) =>
          appendToThread({
            post,
            teamId: stream.teamId,
            actorId: actor.id,
            content,
            eventId,
            createdAt,
          }),
      });

      yield* writeAppStreamLogEntries([
        {
          id: eventId,
          teamId: stream.teamId,
          appStreamId: stream.id,
          postId: written.postId,
          commentId: Option.getOrNull(written.commentId),
          createdAt,
        },
      ]).pipe(withDb);
      yield* recordAppStreamEvent({ appStreamId: stream.id, at: createdAt }).pipe(withDb);

      return { ...written, actorId: actor.id, eventId, teamId: stream.teamId };
    });

    return {
      ingest: Effect.fn("appStreams.ingest")(function* (options: IngestAppStreamEventOptions) {
        yield* Effect.annotateCurrentSpan({
          "appStream.id": options.stream.id,
          source: options.event.source,
        });

        const type = documentType(yield* findThread(options.stream.id, options.event.threadKey));
        const content = yield* prepareStreamDocument({ body: options.event.body, type });

        const result = yield* db.$transaction(
          ingestLocked({ ...options, prepared: { type, content } }),
        );

        yield* Effect.annotateCurrentSpan({ created: result.created, promoted: result.promoted });

        return result;
      }),
    };
  }),
}) {}
