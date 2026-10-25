import type { MemoryScope } from "@reintersect/agent-memory";
import type { Prisma } from "@reintersect/database";
import type { JSONContent } from "@tiptap/core";
import type { AddJobError, GetQueueError } from "#exports/errors/index";
import { confirmQueryEntities, queryEntityCandidates, scopeKey } from "@reintersect/agent-memory";
import { PrismaService } from "@reintersect/database";
import { conversationTitlePlainText, convertToPlainText } from "@reintersect/tiptap/server";
import { Context, Effect, Array as EffectArray, HashSet, Option, pipe, Record } from "effect";
import { PUBLISHED_COMMENT } from "#lib/publishedMessages";
import { memoryExtrasOn } from "#memory/extrasFlag";
import { publicCirclesWithMemory } from "#memory/publicCircleScopes";
import { documentVoiceMemoHeadlines } from "#voiceMemos/headlines";

export const SCORE_NOTIFICATION_RELEVANCE_JOB = "score-notification-relevance";

export const RELEVANCE_REPLY_LIMIT = 20;

export interface ScheduleNotificationRelevanceOptions {
  readonly notificationIds: ReadonlyArray<string>;
  readonly postId: string;
  readonly replyIds: ReadonlyArray<string>;
}

export const notificationRelevanceKey = ({
  notificationIds,
  postId,
  replyIds,
}: ScheduleNotificationRelevanceOptions) => {
  const window = Option.getOrElse(EffectArray.last(replyIds), () => "post");
  const batch = Option.getOrElse(EffectArray.head(notificationIds), () => "none");

  return `relevance-${postId}-${window}-${batch}`;
};

export interface NotificationRelevanceSchedulingService {
  readonly schedule: (
    options: ScheduleNotificationRelevanceOptions,
  ) => Effect.Effect<void, AddJobError | GetQueueError>;
}

export class NotificationRelevanceScheduling extends Context.Tag(
  "@reintersect/background-jobs/NotificationRelevanceScheduling",
)<NotificationRelevanceScheduling, NotificationRelevanceSchedulingService>() {}

const RELEVANCE_POST_SELECT = {
  id: true,
  content: true,
  teamId: true,
  title: true,
  aiGeneratedTitle: true,
  team: { select: { orgId: true } },
} satisfies Prisma.TeamMessageBoardPostSelect;

type RelevancePost = Prisma.TeamMessageBoardPostGetPayload<{
  select: typeof RELEVANCE_POST_SELECT;
}>;

export interface RecipientRelevance {
  readonly memberId: string;
  readonly relevance: number;
}

export interface ScoreRecipientsOptions {
  readonly postId: string;
  readonly recipients: ReadonlyArray<string>;
  readonly replyIds: ReadonlyArray<string>;
}

export const relevanceScoringEnabled = (organizationId: string) =>
  memoryExtrasOn({ job: SCORE_NOTIFICATION_RELEVANCE_JOB, organizationId });

export const relevanceScoringEnabledForPost = Effect.fn("notifications.relevance.enabledForPost")(
  function* (postId: string) {
    const db = yield* PrismaService;

    const post = yield* db.teamMessageBoardPost
      .findUnique({ where: { id: postId }, select: { team: { select: { orgId: true } } } })
      .pipe(Effect.map(Option.fromNullable));

    if (Option.isNone(post)) return false;

    return yield* relevanceScoringEnabled(post.value.team.orgId);
  },
);

export const scheduleNotificationRelevance = Effect.fn("notifications.relevance.scheduleForPost")(
  function* ({ notificationIds, postId, replyIds }: ScheduleNotificationRelevanceOptions) {
    if (!EffectArray.isNonEmptyReadonlyArray(notificationIds)) return;

    const relevance = yield* NotificationRelevanceScheduling;

    const enabled = yield* relevanceScoringEnabledForPost(postId);

    if (!enabled) return;

    yield* relevance.schedule({ notificationIds, postId, replyIds });
  },
);

export interface ScheduleReplyRelevanceOptions {
  readonly notificationIds: ReadonlyArray<string>;
  readonly replyIds: ReadonlyArray<string>;
}

export const scheduleReplyRelevance = Effect.fn("notifications.relevance.scheduleForReplies")(
  function* ({ notificationIds, replyIds }: ScheduleReplyRelevanceOptions) {
    if (!EffectArray.isNonEmptyReadonlyArray(notificationIds)) return;
    if (!EffectArray.isNonEmptyReadonlyArray(replyIds)) return;

    const db = yield* PrismaService;

    const replies = yield* db.teamMessageBoardPostComment.findMany({
      where: { ...PUBLISHED_COMMENT, id: { in: [...replyIds] } },
      select: { id: true, postId: true },
      orderBy: { createdAt: "asc" },
    });
    const conversation = EffectArray.findFirst(replies, (reply) =>
      Option.fromNullable(reply.postId),
    );

    if (Option.isNone(conversation)) return;

    const postId = conversation.value;

    yield* scheduleNotificationRelevance({
      notificationIds,
      postId,
      replyIds: EffectArray.filterMap(replies, (reply) =>
        reply.postId === postId ? Option.some(reply.id) : Option.none(),
      ),
    });
  },
);

const relevanceScopes = Effect.fn("notifications.relevance.scopes")(function* (
  post: RelevancePost,
) {
  const organizationId = post.team.orgId;
  const publicScopes = yield* publicCirclesWithMemory({
    organizationId,
    exceptCircleId: post.teamId,
  });

  return [
    { kind: "circle", organizationId, teamId: post.teamId },
    { kind: "workspace", organizationId },
    ...publicScopes,
  ] satisfies ReadonlyArray<MemoryScope>;
});

interface PostEntityNamesOptions {
  readonly post: RelevancePost;
  readonly scopes: ReadonlyArray<MemoryScope>;
}

const postEntityNames = Effect.fn("notifications.relevance.postEntities")(function* ({
  post,
  scopes,
}: PostEntityNamesOptions) {
  const db = yield* PrismaService;

  const organizationId = post.team.orgId;
  const remembered = yield* db.agentMemoryEntity.groupBy({
    by: ["normalizedName"],
    where: { organizationId, memory: { provenance: { some: { postId: post.id } } } },
  });
  const title = yield* conversationTitlePlainText(post);
  const voiceMemos = yield* documentVoiceMemoHeadlines({
    organizationId,
    documents: [post.content as JSONContent],
  });
  const body = yield* convertToPlainText("posts", post.content as JSONContent, { voiceMemos });
  const written = yield* confirmQueryEntities({
    names: queryEntityCandidates([title, body].join("\n\n")),
    organizationId,
    scopes,
  });

  return HashSet.fromIterable([
    ...EffectArray.map(remembered, ({ normalizedName }) => normalizedName),
    ...written,
  ]);
});

interface ReplyEntityNamesOptions extends PostEntityNamesOptions {
  readonly replyIds: EffectArray.NonEmptyReadonlyArray<string>;
}

const replyEntityNames = Effect.fn("notifications.relevance.replyEntities")(function* ({
  post,
  replyIds,
  scopes,
}: ReplyEntityNamesOptions) {
  const db = yield* PrismaService;

  const organizationId = post.team.orgId;
  const remembered = yield* db.agentMemoryEntity.groupBy({
    by: ["normalizedName"],
    where: { organizationId, memory: { provenance: { some: { replyId: { in: [...replyIds] } } } } },
  });
  const replies = yield* db.teamMessageBoardPostComment.findMany({
    where: { ...PUBLISHED_COMMENT, id: { in: [...replyIds] }, postId: post.id },
    select: { content: true },
    orderBy: { createdAt: "desc" },
    take: RELEVANCE_REPLY_LIMIT,
  });
  const voiceMemos = yield* documentVoiceMemoHeadlines({
    organizationId,
    documents: EffectArray.map(replies, ({ content }) => content as JSONContent),
  });
  const replyTexts = yield* Effect.forEach(replies, ({ content }) =>
    convertToPlainText("comments", content as JSONContent, { voiceMemos }),
  );
  const written = yield* confirmQueryEntities({
    names: queryEntityCandidates(replyTexts.join("\n\n")),
    organizationId,
    scopes,
  });

  return HashSet.fromIterable([
    ...EffectArray.map(remembered, ({ normalizedName }) => normalizedName),
    ...written,
  ]);
});

const scoredEntityNames = Effect.fn("notifications.relevance.scoredEntities")(function* (
  post: RelevancePost,
  replyIds: ReadonlyArray<string>,
) {
  const scopes = yield* relevanceScopes(post);

  if (!EffectArray.isNonEmptyReadonlyArray(replyIds)) {
    return yield* postEntityNames({ post, scopes });
  }

  const subject = yield* replyEntityNames({ post, replyIds, scopes });

  return HashSet.size(subject) === 0 ? yield* postEntityNames({ post, scopes }) : subject;
});

interface RecipientEntityOptions {
  readonly organizationId: string;
  readonly recipients: ReadonlyArray<string>;
}

const recipientEntityNames = Effect.fn("notifications.relevance.recipientEntities")(function* ({
  organizationId,
  recipients,
}: RecipientEntityOptions) {
  const db = yield* PrismaService;

  const memberByScopeKey = Record.fromEntries(
    EffectArray.map(
      recipients,
      (memberId) => [scopeKey({ kind: "member", organizationId, memberId }), memberId] as const,
    ),
  );
  const about = yield* db.agentMemoryEntity.groupBy({
    by: ["memberId", "normalizedName"],
    where: {
      organizationId,
      memberId: { in: [...recipients] },
      memory: { scopeKind: { not: "pair" } },
    },
  });
  const owned = yield* db.agentMemoryEntity.groupBy({
    by: ["scopeKey", "normalizedName"],
    where: { organizationId, scopeKey: { in: Record.keys(memberByScopeKey) } },
  });

  return pipe(
    [
      ...EffectArray.map(
        about,
        ({ memberId, normalizedName }) => [memberId ?? "", normalizedName] as const,
      ),
      ...EffectArray.map(
        owned,
        ({ scopeKey: key, normalizedName }) =>
          [Option.getOrElse(Record.get(memberByScopeKey, key), () => ""), normalizedName] as const,
      ),
    ],
    EffectArray.groupBy(([member]) => member),
    Record.map((named) => HashSet.fromIterable(EffectArray.map(named, ([, name]) => name))),
  );
});

export const scoreRecipients = Effect.fn("notifications.relevance.scoreRecipients")(function* ({
  postId,
  recipients,
  replyIds,
}: ScoreRecipientsOptions) {
  const db = yield* PrismaService;

  const found = yield* db.teamMessageBoardPost
    .findUnique({ where: { id: postId }, select: RELEVANCE_POST_SELECT })
    .pipe(Effect.map(Option.fromNullable));

  if (Option.isNone(found) || recipients.length === 0) {
    return EffectArray.empty<RecipientRelevance>();
  }

  const post = found.value;
  const subjectNames = yield* scoredEntityNames(post, replyIds);
  const subjectEntityCount = HashSet.size(subjectNames);

  if (subjectEntityCount === 0) return EffectArray.empty<RecipientRelevance>();

  const namesByMember = yield* recipientEntityNames({
    organizationId: post.team.orgId,
    recipients,
  });

  return EffectArray.map(recipients, (memberId) => ({
    memberId,
    relevance:
      HashSet.size(
        HashSet.intersection(
          subjectNames,
          Option.getOrElse(Record.get(namesByMember, memberId), () => HashSet.empty<string>()),
        ),
      ) / subjectEntityCount,
  }));
});
