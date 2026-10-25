import type { CircleScope } from "#circleChat/types";
import type { GatherSignalsOptions } from "./types.ts";
import { modelText } from "@reintersect/chat-structuring/contract";
import { circleAgentReaderCircleWhere, PrismaService } from "@reintersect/database";
import { circleAgentReader } from "@reintersect/database/circleAgent";
import { getChatMessagePermalink, getConversationPermalink } from "@reintersect/effect/schema";
import { appUrl } from "@reintersect/effect/utils";
import { Array, Effect, Option } from "effect";
import { loadCircleAgentNotepad } from "#circleAgent/notepad/load";
import { STRUCTURING_MESSAGE_SELECT, toStructuringMessage } from "#circleChat/load/messages";
import { PUBLISHED_COMMENT } from "#lib/publishedMessages";
import { loadProactiveCard } from "./load.ts";
import { SceneCandidate } from "./types.ts";

export const DETECTION_AUDIENCE_LIMIT = 200;

export const FOLLOW_UP_STRENGTH = 0.9;

export const loadDetectionAudience = Effect.fn("circleChat.proactive.signals.audience")(function* (
  scope: CircleScope,
) {
  const db = yield* PrismaService;

  const circles = yield* db.team.findMany({
    where: circleAgentReaderCircleWhere(
      circleAgentReader({ orgId: scope.organizationId, grantCircleId: scope.teamId }),
    ),
    orderBy: { id: "asc" },
    take: DETECTION_AUDIENCE_LIMIT,
    select: { id: true },
  });

  return Array.dedupe([scope.teamId, ...Array.map(circles, ({ id }) => id)]);
});

export type SubjectOptions = Pick<GatherSignalsOptions, "scope" | "postId" | "anchorMessageId">;

export const loadSubject = Effect.fn("circleChat.proactive.signals.subject")(function* ({
  scope,
  postId,
  anchorMessageId,
}: SubjectOptions) {
  const db = yield* PrismaService;

  const anchorLookup = Effect.transposeMapOption(anchorMessageId, (id) =>
    db.teamMessageBoardPostComment.findFirst({
      where: { ...PUBLISHED_COMMENT, id, teamId: scope.teamId, postId },
      select: STRUCTURING_MESSAGE_SELECT,
    }),
  );
  const [loaded, team, anchorRow] = yield* Effect.all(
    [
      loadProactiveCard({ teamId: scope.teamId, postId }),
      db.team.findUnique({
        where: { id: scope.teamId },
        select: { id: true, slug: true, name: true },
      }),
      anchorLookup,
    ],
    { concurrency: 3 },
  );
  const anchor = Option.map(Option.flatMap(anchorRow, Option.fromNullable), toStructuringMessage);
  const anchorMissing = Option.isSome(anchorMessageId) && Option.isNone(anchor);

  return Option.flatMap(
    Option.all({ loaded, circle: Option.fromNullable(team) }),
    ({ loaded: { card, conversation }, circle }) =>
      Option.liftPredicate(
        {
          subject: {
            postId,
            circle,
            card,
            title: conversation.title,
            anchor,
            queryText: Option.match(anchor, {
              onNone: () => `${conversation.title} ${conversation.line}`.trim(),
              onSome: ({ message }) => modelText(message).trim(),
            }),
            permalink: Option.match(anchor, {
              onNone: () =>
                getConversationPermalink({ origin: appUrl, teamSlug: circle.slug, postId }),
              onSome: ({ message }) =>
                getChatMessagePermalink({
                  origin: appUrl,
                  teamSlug: circle.slug,
                  messageId: message.id,
                }),
            }),
          },
          openQuestionIds: Array.map(conversation.openQuestions, ({ messageId }) => messageId),
        },
        () => !anchorMissing,
      ),
  );
});

export interface FollowUpOptions {
  readonly scope: CircleScope;
  readonly postId: string;
  readonly nowMs: number;
}

export const loadFollowUp = Effect.fn("circleChat.proactive.signals.followUp")(function* ({
  scope,
  postId,
  nowMs,
}: FollowUpOptions) {
  const notepad = yield* loadCircleAgentNotepad({
    organizationId: scope.organizationId,
    circleId: scope.teamId,
    connected: scope.connected,
    asOf: new Date(nowMs),
    anchors: { postId: Option.some(postId), memberIds: [] },
  });

  return Option.map(
    Array.findFirst(
      notepad.notes,
      ({ kind, anchorPostId }) => kind === "followUp" && Option.contains(anchorPostId, postId),
    ),
    ({ id, text }) => SceneCandidate.follow_up({ strength: FOLLOW_UP_STRENGTH, noteId: id, text }),
  );
});
