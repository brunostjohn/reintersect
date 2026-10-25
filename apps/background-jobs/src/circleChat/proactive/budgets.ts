import type { Prisma } from "@reintersect/database";
import type { CircleTaskKind } from "@reintersect/database/generatedClient";
import type {
  LevelPolicy,
  MentionableMembers,
  ProactiveBudget,
  ProactiveBudgetReason,
  ProactiveBudgetStage,
  ProactiveLane,
  ProactiveLevel,
  ProactivePostEntry,
} from "./types.ts";
import { PrismaService } from "@reintersect/database";
import { sharedConversationIds } from "@reintersect/zero/mutations";
import { Array, Duration, Effect, HashMap, HashSet, Option, Order, Schema } from "effect";
import { PUBLISHED_COMMENT } from "#lib/publishedMessages";
import {
  PROACTIVE_BUDGET_DAY,
  PROACTIVE_LEVEL_POLICY,
  WORKSPACE_PROACTIVE_LIMITS,
} from "./levels.ts";

export const PROACTIVE_TASK_OUTCOMES = [
  "look",
  "below",
  "budget",
  "voice",
  "judge_rejected",
  "jev_failed",
  "scheduled",
] as const;

export const ProactiveTaskOutcomeSchema = Schema.Literal(...PROACTIVE_TASK_OUTCOMES);

export type ProactiveTaskOutcome = typeof ProactiveTaskOutcomeSchema.Type;

const TURN_TASKS: ReadonlyArray<CircleTaskKind> = ["ambient", "overlap"];

const PROACTIVE_POST_SELECT = {
  teamId: true,
  postId: true,
  messageId: true,
  kind: true,
  mentionedMemberIds: true,
  createdAt: true,
} satisfies Prisma.ProactiveMessageSelect;

const ALLOWED: ProactiveBudget = { allowed: true };

const refused = (reason: ProactiveBudgetReason): ProactiveBudget => ({ allowed: false, reason });

const within = (nowMs: number, window: Duration.Duration) => (atMs: number) =>
  atMs > nowMs - Duration.toMillis(window);

const since = (nowMs: number, window: Duration.Duration) => ({
  gt: new Date(nowMs - Duration.toMillis(window)),
});

type OverlapEntry = Pick<ProactivePostEntry, "kind" | "postId" | "messageId">;

export const isOverlapOpening = ({ kind, postId, messageId }: OverlapEntry) =>
  kind === "overlap" &&
  Option.exists(postId, (id) => sharedConversationIds(id).openerMessageId === messageId);

export const isOverlapPointer = (entry: OverlapEntry) =>
  entry.kind === "overlap" && !isOverlapOpening(entry);

export const isUncountedNote = (entry: OverlapEntry) =>
  entry.kind === "run_steer" || isOverlapPointer(entry);

const mentioning = (entries: ReadonlyArray<ProactivePostEntry>, memberId: string) =>
  Array.filter(entries, ({ mentionedMemberIds }) => Array.contains(mentionedMemberIds, memberId));

const latestAt = (entries: ReadonlyArray<ProactivePostEntry>) =>
  Array.match(
    Array.map(entries, ({ atMs }) => atMs),
    {
      onEmpty: () => Option.none<number>(),
      onNonEmpty: (times) => Option.some(Array.max(times, Order.number)),
    },
  );

interface LedgerOptions {
  readonly organizationId: string;
  readonly postId: Option.Option<string>;
  readonly nowMs: number;
}

const loadPostLedger = Effect.fn("circleChat.proactive.budgets.posts")(function* ({
  organizationId,
  postId,
  nowMs,
}: LedgerOptions) {
  const db = yield* PrismaService;

  const rows = yield* db.proactiveMessage.findMany({
    where: {
      team: { orgId: organizationId },
      OR: [
        { createdAt: since(nowMs, PROACTIVE_BUDGET_DAY) },
        ...Option.toArray(
          Option.map(postId, (id) => ({
            postId: id,
            createdAt: since(nowMs, WORKSPACE_PROACTIVE_LIMITS.mentionPerConversationCooldown),
          })),
        ),
      ],
    },
    select: PROACTIVE_POST_SELECT,
  });

  return Array.map(rows, (row) => ({
    teamId: row.teamId,
    postId: Option.fromNullable(row.postId),
    messageId: row.messageId,
    kind: row.kind,
    mentionedMemberIds: row.mentionedMemberIds,
    atMs: row.createdAt.getTime(),
  }));
});

const loadTurnTeamIds = Effect.fn("circleChat.proactive.budgets.turns")(function* ({
  organizationId,
  nowMs,
}: Omit<LedgerOptions, "postId">) {
  const db = yield* PrismaService;

  const rows = yield* db.circleTaskLog.findMany({
    where: {
      team: { orgId: organizationId },
      task: { in: [...TURN_TASKS] },
      outcome: "applied",
      createdAt: since(nowMs, PROACTIVE_BUDGET_DAY),
    },
    select: { teamId: true },
  });

  return Array.map(rows, ({ teamId }) => teamId);
});

interface RepliedSinceOptions {
  readonly postId: string;
  readonly lastMentions: HashMap.HashMap<string, number>;
}

const loadRepliedSince = Effect.fn("circleChat.proactive.budgets.replies")(function* ({
  postId,
  lastMentions,
}: RepliedSinceOptions) {
  const db = yield* PrismaService;

  const mentionTimes = Array.fromIterable(HashMap.values(lastMentions));

  if (!Array.isNonEmptyReadonlyArray(mentionTimes)) return HashSet.empty<string>();

  const replies = yield* db.teamMessageBoardPostComment.findMany({
    where: {
      ...PUBLISHED_COMMENT,
      postId,
      createdAt: { gt: new Date(Array.min(mentionTimes, Order.number)) },
      author: { memberId: { in: Array.fromIterable(HashMap.keys(lastMentions)) } },
    },
    select: { createdAt: true, author: { select: { memberId: true } } },
  });

  return HashSet.fromIterable(
    Array.filterMap(replies, ({ createdAt, author }) =>
      Option.filter(Option.fromNullable(author.memberId), (memberId) =>
        Option.exists(HashMap.get(lastMentions, memberId), (atMs) => createdAt.getTime() > atMs),
      ),
    ),
  );
});

interface BlockedMembersOptions {
  readonly posts: ReadonlyArray<ProactivePostEntry>;
  readonly postId: Option.Option<string>;
  readonly memberIds: ReadonlyArray<string>;
  readonly nowMs: number;
}

const blockedMembers = Effect.fn("circleChat.proactive.budgets.blocked")(function* ({
  posts,
  postId,
  memberIds,
  nowMs,
}: BlockedMembersOptions) {
  const today = Array.filter(posts, ({ atMs }) => within(nowMs, PROACTIVE_BUDGET_DAY)(atMs));
  const overDaily = Array.filter(
    memberIds,
    (memberId) =>
      mentioning(today, memberId).length >= WORKSPACE_PROACTIVE_LIMITS.mentionsPerPersonPerDay,
  );
  const inConversation = Option.match(postId, {
    onNone: () => Array.empty<ProactivePostEntry>(),
    onSome: (id) =>
      Array.filter(
        posts,
        (entry) =>
          Option.contains(entry.postId, id) &&
          within(nowMs, WORKSPACE_PROACTIVE_LIMITS.mentionPerConversationCooldown)(entry.atMs),
      ),
  });
  const lastMentions = HashMap.fromIterable(
    Array.filterMap(memberIds, (memberId) =>
      Option.map(
        latestAt(mentioning(inConversation, memberId)),
        (atMs) => [memberId, atMs] as const,
      ),
    ),
  );

  const replied = yield* Option.match(postId, {
    onNone: () => Effect.succeed(HashSet.empty<string>()),
    onSome: (id) => loadRepliedSince({ postId: id, lastMentions }),
  });
  const awaitingReply = Array.filter(
    Array.fromIterable(HashMap.keys(lastMentions)),
    (memberId) => !HashSet.has(replied, memberId),
  );

  return HashSet.fromIterable([...overDaily, ...awaitingReply]);
});

const splitMembers = (
  memberIds: ReadonlyArray<string>,
  blocked: HashSet.HashSet<string>,
): MentionableMembers => {
  const [mentionable, blockedIds] = Array.partition(Array.dedupe(memberIds), (memberId) =>
    HashSet.has(blocked, memberId),
  );

  return { mentionable, blocked: blockedIds };
};

export interface MentionableMembersOptions {
  readonly organizationId: string;
  readonly postId: Option.Option<string>;
  readonly nowMs: number;
  readonly memberIds: ReadonlyArray<string>;
}

export const mentionableMembers = Effect.fn("circleChat.proactive.mentionableMembers")(function* ({
  organizationId,
  postId,
  nowMs,
  memberIds,
}: MentionableMembersOptions) {
  if (!Array.isNonEmptyReadonlyArray(memberIds)) return splitMembers([], HashSet.empty());

  const posts = yield* loadPostLedger({ organizationId, postId, nowMs });
  const blocked = yield* blockedMembers({ posts, postId, memberIds, nowMs });

  return splitMembers(memberIds, blocked);
});

interface BudgetRuleOptions {
  readonly policy: LevelPolicy;
  readonly lane: ProactiveLane;
  readonly teamId: string;
  readonly postId: Option.Option<string>;
  readonly nowMs: number;
  readonly posts: ReadonlyArray<ProactivePostEntry>;
  readonly turnTeamIds: Option.Option<ReadonlyArray<string>>;
  readonly mentionsBlocked: boolean;
}

const budgetReason = ({
  policy,
  lane,
  teamId,
  postId,
  nowMs,
  posts,
  turnTeamIds,
  mentionsBlocked,
}: BudgetRuleOptions) => {
  const counted = Array.filter(posts, (entry) => !isUncountedNote(entry));
  const today = Array.filter(counted, ({ atMs }) => within(nowMs, PROACTIVE_BUDGET_DAY)(atMs));
  const circleToday = Array.filter(today, (entry) => entry.teamId === teamId);
  const circleTurns = Option.map(turnTeamIds, (ids) => Array.filter(ids, (id) => id === teamId));
  const workspaceTurns = Option.map(turnTeamIds, (ids) => ids.length);
  const conversationPosts = Option.match(postId, {
    onNone: () => 0,
    onSome: (id) =>
      Array.filter(
        counted,
        (entry) =>
          Option.contains(entry.postId, id) &&
          within(nowMs, policy.postsPerConversation.per)(entry.atMs),
      ).length,
  });
  const openings = Array.filter(today, isOverlapOpening).length;
  const checks: ReadonlyArray<readonly [ProactiveBudgetReason, boolean]> = [
    [
      "circle_turns",
      Option.exists(circleTurns, ({ length }) => length >= policy.turnsPerCircleDay),
    ],
    ["circle_posts", circleToday.length >= policy.postsPerCircleDay],
    ["spacing", Array.some(circleToday, ({ atMs }) => within(nowMs, policy.minSpacing)(atMs))],
    ["conversation", conversationPosts >= policy.postsPerConversation.count],
    ["workspace_posts", today.length >= WORKSPACE_PROACTIVE_LIMITS.postsPerDay],
    [
      "workspace_turns",
      Option.exists(workspaceTurns, (count) => count >= WORKSPACE_PROACTIVE_LIMITS.turnsPerDay),
    ],
    [
      "overlap_openings",
      lane === "overlap" && openings >= WORKSPACE_PROACTIVE_LIMITS.overlapOpeningsPerDay,
    ],
    ["person_mentions", mentionsBlocked],
  ];

  return Option.map(
    Array.findFirst(checks, ([, hit]) => hit),
    ([reason]) => reason,
  );
};

export interface ProactiveBudgetOptions {
  readonly organizationId: string;
  readonly teamId: string;
  readonly postId: Option.Option<string>;
  readonly level: ProactiveLevel;
  readonly lane: ProactiveLane;
  readonly stage: ProactiveBudgetStage;
  readonly nowMs: number;
  readonly mentionedMemberIds: ReadonlyArray<string>;
}

export const proactiveBudget = Effect.fn("circleChat.proactive.budget")(function* ({
  organizationId,
  teamId,
  postId,
  level,
  lane,
  stage,
  nowMs,
  mentionedMemberIds,
}: ProactiveBudgetOptions) {
  const turns = Effect.if(stage === "detection", {
    onTrue: () => Effect.map(loadTurnTeamIds({ organizationId, nowMs }), Option.some),
    onFalse: () => Effect.succeed(Option.none<ReadonlyArray<string>>()),
  });
  const [posts, turnTeamIds] = yield* Effect.all(
    [loadPostLedger({ organizationId, postId, nowMs }), turns],
    { concurrency: 2 },
  );
  const blocked = yield* blockedMembers({ posts, postId, memberIds: mentionedMemberIds, nowMs });
  const reason = budgetReason({
    policy: PROACTIVE_LEVEL_POLICY[level],
    lane,
    teamId,
    postId,
    nowMs,
    posts,
    turnTeamIds,
    mentionsBlocked: HashSet.size(blocked) > 0,
  });

  yield* Effect.annotateCurrentSpan({
    teamId,
    level,
    lane,
    stage,
    reason: Option.getOrNull(reason),
  });

  return Option.match(reason, { onNone: () => ALLOWED, onSome: refused });
});
