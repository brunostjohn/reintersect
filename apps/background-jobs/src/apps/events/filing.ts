import type { AppMessageFiledPayload } from "./schemas";
import type { EventInstall } from "./types";
import { PrismaService } from "@reintersect/database";
import { surfaceTitle } from "@reintersect/zero/mutations";
import { Array, Effect, HashMap, Option, pipe } from "effect";
import { EmitAppMessageFiledEventsDefinition } from "#jobDefinitions/filing";
import { implementJob } from "#lib/jobs/index";
import { PUBLISHED_COMMENT } from "#lib/publishedMessages";
import { chatEventAudience } from "./chatCircle";
import { enqueueAppEvents, eventTitle, queueAppEvent } from "./payloads";

const conversationTitles = Effect.fn("appEvents.conversationTitles")(function* (
  postIds: ReadonlyArray<string>,
) {
  const db = yield* PrismaService;

  const posts = yield* db.teamMessageBoardPost.findMany({
    where: { id: { in: [...postIds] } },
    select: {
      id: true,
      title: true,
      aiGeneratedTitle: true,
      card: { select: { titleText: true } },
    },
  });

  return HashMap.fromIterable(
    Array.map(posts, (post) => [
      post.id,
      eventTitle(post.card?.titleText ?? surfaceTitle(post).titleText),
    ]),
  );
});

const filedEvents = Effect.fn("appEvents.filedEvents")(function* ({
  teamId,
  filing,
  changes,
}: AppMessageFiledPayload) {
  const db = yield* PrismaService;

  const moved = Array.filter(changes, ({ fromPostId, toPostId }) => fromPostId !== toPostId);

  if (!Array.isNonEmptyReadonlyArray(moved)) return [];

  const audience = yield* chatEventAudience(teamId, "message.filed");

  if (Option.isNone(audience)) return [];

  const { circle, installs } = audience.value;
  const messages = yield* db.teamMessageBoardPostComment.findMany({
    where: {
      id: { in: Array.map(moved, ({ messageId }) => messageId) },
      teamId,
      ...PUBLISHED_COMMENT,
    },
    select: { id: true, author: { select: { appInstallId: true } } },
  });
  const authorInstalls = HashMap.fromIterable(
    Array.map(messages, ({ id, author }) => [id, author.appInstallId]),
  );
  const titles = yield* conversationTitles(
    Array.filterMap(moved, ({ toPostId }) => Option.fromNullable(toPostId)),
  );
  const queued = yield* Effect.forEach(
    Array.filter(moved, ({ messageId }) => HashMap.has(authorInstalls, messageId)),
    ({ messageId, fromPostId, toPostId }) =>
      queueAppEvent({
        installs: Array.filter(
          installs,
          ({ id }: EventInstall) => !Option.contains(HashMap.get(authorInstalls, messageId), id),
        ),
        type: "message.filed",
        data: {
          messageId,
          circleId: circle.id,
          conversationId: toPostId,
          previousConversationId: fromPostId,
          conversationTitle: pipe(
            Option.fromNullable(toPostId),
            Option.flatMap((postId) => HashMap.get(titles, postId)),
            Option.getOrNull,
          ),
          filing,
        },
      }),
  );

  return Array.flatten(queued);
});

export const EmitAppMessageFiledEvents = implementJob(EmitAppMessageFiledEventsDefinition, {
  run: Effect.fn("EmitAppMessageFiledEventsJob.run")(function* (payload) {
    const db = yield* PrismaService;

    const events = yield* filedEvents(payload);

    yield* db
      .$transaction(enqueueAppEvents(events))
      .pipe(Effect.when(() => Array.isNonEmptyReadonlyArray(events)));
  }),
});
