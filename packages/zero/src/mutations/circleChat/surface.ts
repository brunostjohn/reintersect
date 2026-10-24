import type { CircleStreamEntryKind, ConversationChangeSource } from "@reintersect/effect/schema";
import type { JSONContent } from "@tiptap/core";
import {
  anchorEntryId,
  chatPromotionRows,
  conversationMemberId,
  isChatCapableCircle,
} from "@reintersect/database/circleChat";
import { clampSortPath } from "@reintersect/database/ulid";
import { TransactionService } from "@reintersect/effect/clientServices";
import {
  documentNode,
  paragraphNode,
  plainTextFromContent,
  textDocument,
} from "@reintersect/tiptap/isomorphic";
import { Array, Effect, HashSet, Option } from "effect";
import { builder } from "#builder";
import { LEGACY_POST_INSERT_DEFAULTS, teamHead, withConnectionPeers } from "#helpers/index";
import { isChatFlagEnabled, logTombstones } from "#mutations/circleChat/serverHooks";
import {
  adjustTeamHeadCounters,
  advanceTeamHead,
  ensureTeamHead,
  updateTeamHead,
} from "#mutations/circleState";

export const conversationTitleDocument = (titleText: string) =>
  titleText === "" ? documentNode([paragraphNode()]) : textDocument(titleText);

interface SurfaceTitleSource {
  readonly title: unknown;
  readonly aiGeneratedTitle: string | null;
}

export const surfaceTitle = ({ title, aiGeneratedTitle }: SurfaceTitleSource) => {
  const personTitle = plainTextFromContent(title as JSONContent);

  if (personTitle !== "") return { titleText: personTitle, titleSource: "person" as const };

  return { titleText: aiGeneratedTitle?.trim() ?? "", titleSource: "machine" as const };
};

interface InsertStreamEntryOptions {
  readonly id: string;
  readonly teamId: string;
  readonly kind: CircleStreamEntryKind;
  readonly messageId?: string;
  readonly postId?: string;
  readonly callId?: string;
  readonly createdAt: number;
}

export const insertStreamEntry = Effect.fn("circleChat.insertStreamEntry.client")(function* ({
  id,
  teamId,
  kind,
  messageId,
  postId,
  callId,
  createdAt,
}: InsertStreamEntryOptions) {
  const tx = yield* TransactionService;

  yield* tx.mutate.circleStreamEntry.insert({
    id,
    teamId,
    kind,
    messageId: messageId ?? null,
    postId: postId ?? null,
    callId: callId ?? null,
    createdAt,
  });
  yield* advanceTeamHead({ teamId, streamEntryId: id });
});

const chatCircle = (teamId: string) =>
  withConnectionPeers(builder.team.where("id", "=", teamId))
    .related("head")
    .one();

const isChatSurfaceCircle = Effect.fn("circleChat.isChatSurfaceCircle.client")(function* (
  teamId: string,
) {
  const tx = yield* TransactionService;

  const team = yield* tx.run(chatCircle(teamId));

  return team !== undefined && team.kind === "chat" && isChatCapableCircle(team);
});

interface InsertLegacyStreamEntryOptions {
  readonly teamId: string;
  readonly messageId: string;
  readonly eventId: string;
  readonly createdAt: number;
}

export const insertLegacyStreamEntry = Effect.fn("circleChat.insertLegacyStreamEntry.client")(
  function* ({ teamId, messageId, eventId, createdAt }: InsertLegacyStreamEntryOptions) {
    const tx = yield* TransactionService;

    const enabled = yield* isChatFlagEnabled(teamId);

    if (!enabled) return;

    const team = yield* tx.run(chatCircle(teamId));

    if (team === undefined || team.kind !== "chat" || !isChatCapableCircle(team)) return;

    yield* insertStreamEntry({
      id: clampSortPath({
        candidate: eventId,
        lastSortPath: teamHead(team).latestStreamEntryId ?? null,
        nowMs: createdAt,
      }),
      teamId,
      kind: "message",
      messageId,
      createdAt,
    });
  },
);

interface InsertConversationAnchorOptions {
  readonly postId: string;
  readonly teamId: string;
  readonly feedEventId: string | null;
  readonly createdAt: number;
}

export const insertConversationAnchor = Effect.fn("circleChat.insertConversationAnchor.client")(
  function* ({ postId, teamId, feedEventId, createdAt }: InsertConversationAnchorOptions) {
    yield* Option.match(Option.fromNullable(feedEventId), {
      onNone: () => Effect.void,
      onSome: (eventId) =>
        insertStreamEntry({
          id: anchorEntryId(eventId),
          teamId,
          kind: "conversation",
          postId,
          createdAt,
        }).pipe(Effect.whenEffect(isChatSurfaceCircle(teamId))),
    });
  },
);

interface InsertConversationSurfaceOptions {
  readonly postId: string;
  readonly teamId: string;
  readonly titleText: string;
  readonly titleSource: ConversationChangeSource;
  readonly createdAt: number;
  readonly feedEventId: string | null;
  readonly participantMemberIds: ReadonlyArray<string>;
  readonly engaged: boolean;
}

export const insertConversationSurface = Effect.fn("circleChat.insertConversationSurface.client")(
  function* ({
    postId,
    teamId,
    titleText,
    titleSource,
    createdAt,
    feedEventId,
    participantMemberIds,
    engaged,
  }: InsertConversationSurfaceOptions) {
    const tx = yield* TransactionService;

    const existing = yield* tx.run(builder.conversationCard.where("id", "=", postId).one());

    if (existing !== undefined) return;

    yield* tx.mutate.conversationCard.insert({
      id: postId,
      teamId,
      titleText,
      titleSource,
      phase: "discussing",
      phaseSource: "machine",
      phaseChangedAt: createdAt,
      agreedEvidenceMessageIds: [],
      engaged,
      lineShown: false,
      openQuestions: [],
      waitingOnRoom: false,
      lastMessageAt: createdAt,
      revision: 0,
      createdAt,
      updatedAt: createdAt,
    });
    yield* Effect.forEach(
      Array.dedupe(participantMemberIds),
      (memberId) =>
        tx.mutate.conversationMember.insert({
          id: conversationMemberId(postId, memberId),
          teamId,
          postId,
          memberId,
          participant: true,
          waitingOn: false,
          messageCount: 1,
          lastMessageAt: createdAt,
          createdAt,
          updatedAt: createdAt,
        }),
      { discard: true },
    );

    yield* insertConversationAnchor({ postId, teamId, feedEventId, createdAt });
  },
);

interface CreateChatConversationOptions {
  readonly postId: string;
  readonly teamId: string;
  readonly titleText: string;
  readonly titleSource: ConversationChangeSource;
  readonly authorId: string;
  readonly createdAt: number;
  readonly participantMemberIds: ReadonlyArray<string>;
  readonly engaged: boolean;
}

export const createChatConversation = Effect.fn("circleChat.createChatConversation.client")(
  function* ({
    postId,
    teamId,
    titleText,
    titleSource,
    authorId,
    createdAt,
    participantMemberIds,
    engaged,
  }: CreateChatConversationOptions) {
    const tx = yield* TransactionService;

    yield* tx.mutate.teamMessageBoardPost.insert({
      id: postId,
      title: conversationTitleDocument(titleSource === "person" ? titleText : ""),
      content: documentNode([paragraphNode()]),
      aiGeneratedTitle: titleSource === "machine" && titleText !== "" ? titleText : null,
      teamId,
      authorId,
      createdAt,
      updatedAt: createdAt,
      ...LEGACY_POST_INSERT_DEFAULTS,
      seeded: false,
      fromChat: true,
    });
    yield* tx.mutate.teamMessageBoardPostCounts.insert({
      id: postId,
      commentCount: 0,
      eventCount: 0,
      appEventCount: 0,
      updatedAt: createdAt,
    });

    yield* insertConversationSurface({
      postId,
      teamId,
      titleText,
      titleSource,
      createdAt,
      feedEventId: null,
      participantMemberIds,
      engaged,
    });
  },
);

interface PromoteLockedChatConversationOptions {
  readonly post: { readonly id: string; readonly teamId: string };
  readonly eventId: string;
  readonly createdAt: number;
  readonly promotedByMemberId: string;
}

export const promoteLockedChatConversation = Effect.fn(
  "circleChat.promoteLockedChatConversation.client",
)(function* ({
  post,
  eventId,
  createdAt,
  promotedByMemberId,
}: PromoteLockedChatConversationOptions) {
  const tx = yield* TransactionService;

  const rows = chatPromotionRows({ post, eventId, createdAt, promotedByMemberId });

  yield* tx.mutate.teamMessageBoardEvent.insert(rows.feedEvent);
  yield* tx.mutate.teamMessageBoardPost.update({ id: post.id, ...rows.post });
  yield* adjustTeamHeadCounters({
    teamId: post.teamId,
    postDelta: 1,
    eventDelta: 1,
    activityId: eventId,
  });
});

interface RemoveStreamEntriesOptions {
  readonly teamId: string;
  readonly entries: ReadonlyArray<{ readonly id: string }>;
}

export const removeStreamEntries = Effect.fn("circleChat.removeStreamEntries.client")(function* ({
  teamId,
  entries,
}: RemoveStreamEntriesOptions) {
  const tx = yield* TransactionService;

  if (!Array.isNonEmptyReadonlyArray(entries)) return;

  const head = yield* ensureTeamHead(teamId);
  const removedIds = HashSet.fromIterable(Array.map(entries, ({ id }) => id));

  yield* Effect.forEach(entries, ({ id }) => tx.mutate.circleStreamEntry.delete({ id }), {
    discard: true,
  });

  const headRemoved = Option.exists(
    Option.flatMapNullable(head, ({ latestStreamEntryId }) => latestStreamEntryId),
    (id) => HashSet.has(removedIds, id),
  );

  if (!headRemoved) return;

  const remaining = yield* tx.run(
    builder.circleStreamEntry
      .where("teamId", "=", teamId)
      .where("id", "NOT IN", Array.fromIterable(removedIds))
      .orderBy("id", "desc")
      .one(),
  );

  yield* updateTeamHead({ id: teamId, latestStreamEntryId: remaining?.id ?? null });
});

export const removeConversationAnchors = Effect.fn("circleChat.removeConversationAnchors.client")(
  function* (postId: string) {
    const tx = yield* TransactionService;

    const anchors = yield* tx.run(builder.circleStreamEntry.where("postId", "=", postId));

    yield* Effect.forEach(
      anchors,
      (anchor) => removeStreamEntries({ teamId: anchor.teamId, entries: [anchor] }),
      { discard: true },
    );
  },
);

export const removeConversationSurface = Effect.fn("circleChat.removeConversationSurface.client")(
  function* (postId: string) {
    const tx = yield* TransactionService;

    const mergedPosts = yield* tx.run(
      builder.teamMessageBoardPost.where("mergedIntoPostId", "=", postId),
    );
    const mergedAway = yield* tx.run(
      builder.conversationCard.where(
        "id",
        "IN",
        Array.map(mergedPosts, ({ id }) => id),
      ),
    );
    const card = yield* tx
      .run(builder.conversationCard.where("id", "=", postId).one())
      .pipe(Effect.map(Option.fromNullable));

    yield* removeConversationAnchors(postId);
    yield* Effect.forEach(
      [...Option.toArray(card), ...mergedAway],
      ({ id }) => tx.mutate.conversationCard.delete({ id }),
      { discard: true },
    );

    const legacyPostIds = HashSet.fromIterable(
      Array.map(
        Array.filter(mergedPosts, ({ fromChat }) => !fromChat),
        ({ id }) => id,
      ),
    );

    yield* Effect.forEach(
      Array.filter(mergedAway, ({ id }) => HashSet.has(legacyPostIds, id)),
      ({ id, teamId }) => logTombstones({ teamId, kind: "conversation", entityIds: [id] }),
      { discard: true },
    );
  },
);
