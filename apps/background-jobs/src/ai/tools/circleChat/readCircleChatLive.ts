import type { Tool } from "@effect/ai";
import type { EffectToolFn } from "@reintersect/effect/ai";
import type { ReadCircleChat } from "./readCircleChat";
import { getCirclePermalink } from "@reintersect/effect/schema";
import { CurrentUser } from "@reintersect/effect/services";
import { appUrl } from "@reintersect/effect/utils";
import { Array, Effect, Option, pipe } from "effect";
import { withSafeToolFailure } from "#ai/tools/lib";
import { chatEntries } from "./chatEntries";
import { chatAnchorFor, chatStartOf, defaultDirection, resolveChatScope } from "./chatStart";
import { readChatWindow } from "./chatWindow";
import { readableChat } from "./circleAccess";
import { READ_CIRCLE_CHAT_DEFAULT_LIMIT } from "./readCircleChat";

const EMPTY_NOTE = "There are no messages there.";

const NOTHING_UNREAD_NOTE =
  "Nothing is new since this person last read the chat. Read what came before with from lastRead and direction before.";

const POSTS_CIRCLE_NOTE =
  "This circle is organised as conversations rather than a chat. Browse them with GetConversations.";

export const ReadCircleChatLive = Effect.fn("ai.ReadCircleChatLive")(function* ({
  circleId,
  from,
  messageId,
  since,
  direction,
  limit,
}: Tool.Parameters<typeof ReadCircleChat>): EffectToolFn<typeof ReadCircleChat> {
  const currentUser = yield* CurrentUser;

  const { circleWhere } = yield* readableChat;
  const start = yield* chatStartOf({ from, messageId, since });
  const { scope, anchorEntry } = yield* resolveChatScope({ circleId, start });
  const { anchor, unreadCount, note } = yield* withSafeToolFailure(
    chatAnchorFor({ start, scope, anchorEntry, memberId: currentUser.memberId }),
  );
  const window = yield* withSafeToolFailure(
    readChatWindow({
      scope,
      anchor,
      direction: direction ?? defaultDirection(start),
      limit: limit ?? READ_CIRCLE_CHAT_DEFAULT_LIMIT,
    }),
  );
  const entries = yield* withSafeToolFailure(
    chatEntries({
      rows: window.rows,
      circle: scope.circle,
      sharedOnly: scope.sharedOnly,
      orgId: currentUser.orgId,
      circleWhere,
    }),
  );
  const emptyNote = pipe(
    Option.liftPredicate(POSTS_CIRCLE_NOTE, () => scope.circle.kind === "posts"),
    Option.orElse(() => Option.as(unreadCount, NOTHING_UNREAD_NOTE)),
    Option.getOrElse(() => EMPTY_NOTE),
  );
  const shownNote = Array.isEmptyReadonlyArray(entries) ? Option.some(emptyNote) : note;

  yield* Effect.annotateCurrentSpan({
    "circle_chat.read_start": start._tag,
    "circle_chat.read_entries": entries.length,
    "circle_chat.shared_only": scope.sharedOnly,
  });

  return {
    circle: {
      id: scope.circle.id,
      name: scope.circle.name,
      slug: scope.circle.slug,
      url: getCirclePermalink({ origin: appUrl, teamSlug: scope.circle.slug }),
    },
    entries,
    ...Option.match(
      Option.filter(Array.head(window.rows), () => window.earlier),
      { onNone: () => ({}), onSome: ({ id }) => ({ beforeCursor: id }) },
    ),
    ...Option.match(
      Option.filter(Array.last(window.rows), () => window.later),
      { onNone: () => ({}), onSome: ({ id }) => ({ afterCursor: id }) },
    ),
    ...Option.match(unreadCount, {
      onNone: () => ({}),
      onSome: (count) => ({ unreadCount: count }),
    }),
    ...Option.match(shownNote, { onNone: () => ({}), onSome: (text) => ({ note: text }) }),
  };
});
