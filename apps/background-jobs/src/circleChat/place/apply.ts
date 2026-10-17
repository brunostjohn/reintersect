import type { MessageFiling } from "@reintersect/effect/schema/circleChat";
import type { SessionCtx } from "@reintersect/zero/helpers";
import type { JSONContent } from "@tiptap/core";
import type { PlacementOutcome } from "#circleChat/place/logRows";
import { createHash } from "node:crypto";
import {
  cardTitleViolations,
  newConversationKey,
  SMALLTALK,
  TITLE_MAX_LENGTH,
} from "@reintersect/chat-structuring/contract";
import { PrismaService } from "@reintersect/database";
import { plainTextFromContent } from "@reintersect/tiptap/isomorphic";
import { circleChatSystemMutators } from "@reintersect/zero/mutations";
import { ServerZero } from "@reintersect/zero/server";
import { Array, Effect, HashSet, Option, pipe } from "effect";
import { normalizeVoiceTitle } from "#chatImport/titleVoiceCheck";
import { ensureAgentActor } from "#circleAgent/actor";

const MACHINE_POST_ID_LENGTH = 24;

const TRAILING_JOINERS = /[\s,;:–—-]+$/u;

const fitTitle = (title: string) => {
  if (title.length <= TITLE_MAX_LENGTH) return title;

  const head = title.slice(0, TITLE_MAX_LENGTH + 1);
  const wordEnd = head.lastIndexOf(" ");

  return head.slice(0, wordEnd > 0 ? wordEnd : TITLE_MAX_LENGTH).replace(TRAILING_JOINERS, "");
};

export const machinePostId = (requestKey: string, key: string) =>
  `c${createHash("sha256").update(`${requestKey}:${key}`).digest("hex").slice(0, MACHINE_POST_ID_LENGTH)}`;

export interface ApplyMove {
  readonly messageId: string;
  readonly conversation: string;
  readonly expected?: MessageState;
}

export interface ApplyPlacementsOptions {
  readonly teamId: string;
  readonly requestKey: string;
  readonly moves: ReadonlyArray<ApplyMove>;
  readonly titleHints: ReadonlyMap<string, string>;
  readonly ctx: SessionCtx;
}

export interface AppliedMessage {
  readonly messageId: string;
  readonly fromPostId: string | null;
  readonly toPostId: string | null;
  readonly outcome: PlacementOutcome;
  readonly filing: MessageFiling;
}

interface MessageState {
  readonly postId: string | null;
  readonly filing: MessageFiling;
}

export const settledOutcome = (
  state: Option.Option<MessageState>,
  expected: string | null,
): PlacementOutcome =>
  Option.match(state, {
    onNone: () => "stale",
    onSome: ({ postId, filing }) => {
      if (filing === "explicit") return "skipped_explicit";
      if (filing === "corrected") return "skipped_person";

      return filing === "machine" && postId === expected ? "applied" : "stale";
    },
  });

export const applyPlacements = Effect.fn("circleChat.place.apply")(function* ({
  teamId,
  requestKey,
  moves,
  titleHints,
  ctx,
}: ApplyPlacementsOptions) {
  const db = yield* PrismaService;
  const zero = yield* ServerZero;

  const messageIds = Array.map(moves, ({ messageId }) => messageId);
  const keys = Array.dedupe(
    Array.filterMap(moves, ({ conversation }) => newConversationKey(conversation)),
  );
  const postIdByKey = new Map(
    Array.map(keys, (key) => [key, machinePostId(requestKey, key)] as const),
  );
  const [before, existingPosts] = yield* Effect.all(
    [
      db.teamMessageBoardPostComment.findMany({
        where: { id: { in: messageIds } },
        select: { id: true, postId: true, content: true },
        orderBy: [{ createdAt: "asc" }, { id: "asc" }],
      }),
      db.teamMessageBoardPost.findMany({
        where: { id: { in: Array.fromIterable(postIdByKey.values()) } },
        select: { id: true },
      }),
    ],
    { concurrency: 2 },
  );
  const existing = HashSet.fromIterable(Array.map(existingPosts, ({ id }) => id));
  const expectedPostId = (conversation: string) =>
    Option.match(newConversationKey(conversation), {
      onNone: () => (conversation === SMALLTALK ? null : conversation),
      onSome: (key) => postIdByKey.get(key) ?? null,
    });
  const targetOf = (conversation: string) =>
    Option.match(Option.fromNullable(expectedPostId(conversation)), {
      onNone: () => conversation,
      onSome: (postId) => (HashSet.has(existing, postId) ? postId : conversation),
    });
  const firstMessageTitle = (key: string) =>
    pipe(
      Array.findFirst(before, ({ id }) =>
        Array.some(
          moves,
          ({ messageId, conversation }) =>
            messageId === id && Option.contains(newConversationKey(conversation), key),
        ),
      ),
      Option.map(({ content }) =>
        fitTitle(normalizeVoiceTitle(plainTextFromContent(content as JSONContent))),
      ),
      Option.getOrElse(() => ""),
    );
  const titleOf = (key: string) =>
    pipe(
      Option.fromNullable(titleHints.get(key)),
      Option.map(normalizeVoiceTitle),
      Option.filter((hint) => !Array.isNonEmptyReadonlyArray(cardTitleViolations(hint))),
      Option.getOrElse(() => firstMessageTitle(key)),
    );
  const newConversations = Array.filterMap(keys, (key) =>
    Option.map(
      Option.filter(
        Option.fromNullable(postIdByKey.get(key)),
        (postId) => !HashSet.has(existing, postId),
      ),
      (postId) => ({ key, postId, titleText: titleOf(key) }),
    ),
  );

  yield* ensureAgentActor.pipe(Effect.when(() => Array.isNonEmptyReadonlyArray(newConversations)));
  yield* zero.runMutator(circleChatSystemMutators.applyStructuring, {
    args: {
      teamId,
      requestKey,
      newConversations,
      placements: Array.map(moves, ({ messageId, conversation, expected }) => ({
        messageId,
        conversation: targetOf(conversation),
        expected,
      })),
      cardUpdates: [],
      phaseChanges: [],
    },
    ctx,
  });

  const after = yield* db.teamMessageBoardPostComment.findMany({
    where: { id: { in: messageIds } },
    select: { id: true, postId: true, filing: true },
  });
  const stateOf = (messageId: string) => Array.findFirst(after, ({ id }) => id === messageId);
  const messages = Array.map(moves, ({ messageId, conversation }): AppliedMessage => {
    const state = stateOf(messageId);

    return {
      messageId,
      fromPostId: Option.getOrNull(
        Option.flatMap(
          Array.findFirst(before, ({ id }) => id === messageId),
          ({ postId }) => Option.fromNullable(postId),
        ),
      ),
      toPostId: Option.getOrNull(
        Option.flatMap(state, ({ postId }) => Option.fromNullable(postId)),
      ),
      outcome: settledOutcome(state, expectedPostId(conversation)),
      filing: Option.getOrElse(
        Option.map(state, ({ filing }) => filing),
        (): MessageFiling => "pending",
      ),
    };
  });
  const placedPostIds = HashSet.fromIterable(
    Array.filterMap(after, ({ postId }) => Option.fromNullable(postId)),
  );

  return {
    messages,
    createdPostIds: Array.filterMap(newConversations, ({ postId }) =>
      Option.liftPredicate(postId, (id) => HashSet.has(placedPostIds, id)),
    ),
  };
});
