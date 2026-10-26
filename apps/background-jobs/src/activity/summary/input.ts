import type { ActivitySubjectRef } from "@reintersect/effect/schema";
import type { JSONContent } from "@tiptap/core";
import type { ActivitySummaryItem } from "./prompt";
import { ACTOR_IDENTITY_SELECT, PrismaService } from "@reintersect/database";
import { dmStreamKey } from "@reintersect/effect/schema";
import { convertToPlainText } from "@reintersect/tiptap/server";
import { Array, Effect, Match, Option, pipe, Schema } from "effect";
import { actorLabel, briefText } from "#ai/execute/text";
import { ACTIVITY_SUMMARY_MAX_ITEMS } from "./prompt";

const ITEM_TEXT_MAX = 600;

const boundedText = (text: string) =>
  pipe(
    Option.liftPredicate(briefText(text).trim(), (value) => value.length > 0),
    Option.map((value) =>
      value.length <= ITEM_TEXT_MAX ? value : `${value.slice(0, ITEM_TEXT_MAX - 1).trimEnd()}…`,
    ),
  );

const itemOf = (author: string, content: unknown) =>
  convertToPlainText("comments", content as JSONContent).pipe(
    Effect.map((text) => Option.map(boundedText(text), (bounded) => ({ author, text: bounded }))),
    Effect.catchTag("ConvertToTextError", () => Effect.succeedNone),
  );

export interface ActivitySummarySource {
  readonly memberId: string;
  readonly subject: ActivitySubjectRef;
  readonly readThroughKey: string | null;
  readonly readAt: number | null;
}

const conversationItems = Effect.fn("activity.summary.conversationItems")(function* ({
  memberId,
  subject,
  readThroughKey,
}: ActivitySummarySource) {
  const db = yield* PrismaService;

  const events = yield* db.teamMessageBoardPostEvent.findMany({
    where: {
      rootPostId: subject.id,
      replyId: { not: null },
      reply: { internal: false },
      ...(readThroughKey === null ? {} : { id: { gt: readThroughKey } }),
      NOT: { reply: { author: { member: { id: memberId } } } },
    },
    orderBy: { id: "desc" },
    take: ACTIVITY_SUMMARY_MAX_ITEMS,
    select: { reply: { select: { content: true, author: { select: ACTOR_IDENTITY_SELECT } } } },
  });

  return yield* Effect.forEach(
    Array.filterMap(events, ({ reply }) => Option.fromNullable(reply)),
    (reply) => itemOf(actorLabel(reply.author), reply.content),
  );
});

const dmItems = Effect.fn("activity.summary.dmItems")(function* ({
  memberId,
  subject,
  readThroughKey,
}: ActivitySummarySource) {
  const db = yield* PrismaService;

  const after =
    readThroughKey === null ? 0 : Number.parseInt(readThroughKey.split(":", 1)[0] ?? "0", 10);
  const messages = yield* db.memberChatMessage.findMany({
    where: { fromMemberId: subject.id, toMemberId: memberId, createdAt: { gte: new Date(after) } },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    take: ACTIVITY_SUMMARY_MAX_ITEMS,
    select: {
      id: true,
      createdAt: true,
      content: true,
      fromMember: { select: { user: { select: { firstName: true } } } },
    },
  });

  return yield* Effect.forEach(
    Array.filter(
      messages,
      ({ id, createdAt }) =>
        readThroughKey === null || dmStreamKey(createdAt.getTime(), id) > readThroughKey,
    ),
    (message) => itemOf(message.fromMember.user.firstName ?? "Someone", message.content),
  );
});

const AssistantPartsSchema = Schema.Struct({
  parts: Schema.Array(
    Schema.Union(
      Schema.Struct({ type: Schema.Literal("text"), text: Schema.String }),
      Schema.Struct({ type: Schema.String }),
    ),
  ),
});

const assistantText = (message: unknown) =>
  Option.match(Schema.decodeUnknownOption(AssistantPartsSchema)(message), {
    onNone: () => "",
    onSome: ({ parts }) =>
      Array.filterMap(parts, (part) =>
        "text" in part ? Option.some(part.text) : Option.none(),
      ).join("\n"),
  });

const agentChatItems = Effect.fn("activity.summary.agentChatItems")(function* ({
  subject,
  readAt,
}: ActivitySummarySource) {
  const db = yield* PrismaService;

  const replies = yield* db.memberAgentConversationAssistantMessage.findMany({
    where: {
      conversationId: subject.id,
      completedAt: readAt === null ? { not: null } : { gt: new Date(readAt) },
    },
    orderBy: { completedAt: "desc" },
    take: ACTIVITY_SUMMARY_MAX_ITEMS,
    select: { message: true },
  });

  return Array.map(replies, ({ message }) =>
    Option.map(
      boundedText(assistantText(message)),
      (text): ActivitySummaryItem => ({ author: "Agent", text }),
    ),
  );
});

export const SUMMARIZED_SUBJECT_KINDS = ["conversation", "dm", "agentChat"] as const;

export const loadActivitySummaryItems = (source: ActivitySummarySource) =>
  Effect.map(
    Match.value(source.subject.kind).pipe(
      Match.when("conversation", () => conversationItems(source)),
      Match.when("dm", () => dmItems(source)),
      Match.when("agentChat", () => agentChatItems(source)),
      Match.orElse(() => Effect.succeed(Array.empty<Option.Option<ActivitySummaryItem>>())),
    ),
    (items) => Array.reverse(Array.getSomes(items)),
  );
