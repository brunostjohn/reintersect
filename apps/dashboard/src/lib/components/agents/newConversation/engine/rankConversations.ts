import type { StarterMemory } from "./memory.ts";
import type {
  ContinuityPullRequest,
  ContinuityReason,
  ContinuityRow,
  UnfinishedConversationRow,
  UnfinishedRepository,
} from "./types.ts";
import { m } from "@reintersect/copy/messages";
import { Array, Duration, Option, Order, pipe, Schema } from "effect";
import { todosFromConversationRow } from "$lib/components/agents/model";
import { isConversationDismissed } from "./memory.ts";

export const CONTINUITY_ROW_CAP = 4;
export const CONTINUITY_WINDOW = Duration.days(14);

export interface RankUnfinishedOptions {
  readonly rows: ReadonlyArray<UnfinishedConversationRow>;
  readonly favouriteIds: ReadonlySet<string>;
  readonly memory: StarterMemory;
  readonly now: number;
}

interface CandidateRow {
  readonly fields: Omit<ContinuityRow, "reason">;
  readonly reason: Option.Option<ContinuityReason>;
  readonly lastParticipatedAt: number;
}

interface QualifiedRow {
  readonly continuity: ContinuityRow;
  readonly lastParticipatedAt: number;
}

const REASON_PRECEDENCE: ReadonlyArray<ContinuityReason> = [
  "running",
  "failed",
  "unreadReply",
  "openPullRequest",
  "openTodos",
];

export const isOpenPullRequestState = Schema.is(Schema.Literal("draft", "open"));

const toPullRequest = (repository: UnfinishedRepository): Option.Option<ContinuityPullRequest> =>
  Option.map(
    Option.all({
      number: Option.fromNullable(repository.pullRequestNumber),
      state: Option.liftPredicate(repository.pullRequestState, isOpenPullRequestState),
    }),
    ({ number, state }) => ({
      fullName: `${repository.owner}/${repository.name}`,
      number,
      url: repository.pullRequestUrl,
      state,
    }),
  );

const toCandidateRow = (
  row: UnfinishedConversationRow,
  favouriteIds: ReadonlySet<string>,
): CandidateRow => {
  const { isRunning } = row;
  const pullRequest = Array.findFirst(row.repositories, toPullRequest);
  const todos = todosFromConversationRow(row);
  const openTodoCount = Array.filter(todos, (todo) => todo.status !== "completed").length;
  const nextTodo = pipe(
    Array.findFirst(todos, (todo) => todo.status === "in_progress"),
    Option.orElse(() => Array.findFirst(todos, (todo) => todo.status === "pending")),
    Option.map((todo) => todo.title),
    Option.getOrNull,
  );

  const signals: ReadonlyArray<readonly [ContinuityReason, boolean]> = [
    ["running", isRunning],
    ["failed", row.hasError],
    ["unreadReply", row.hasUnreadReply],
    ["openPullRequest", Option.isSome(pullRequest)],
    ["openTodos", openTodoCount > 0],
  ];

  return {
    fields: {
      conversationId: row.id,
      title: row.title ?? m.common_labels_new_chat(),
      lastMessageAt: row.lastMessageAt,
      isRunning,
      hasError: row.hasError,
      hasUnreadReply: row.hasUnreadReply,
      pullRequest: Option.getOrNull(pullRequest),
      nextTodo,
      openTodoCount,
      isFavourite: favouriteIds.has(row.id),
    },
    reason: Array.findFirst(signals, ([name, active]) =>
      active ? Option.some(name) : Option.none(),
    ),
    lastParticipatedAt: row.lastParticipatedAt,
  };
};

const byContinuity = Order.combineAll<QualifiedRow>([
  Order.mapInput(Order.number, ({ continuity }) => REASON_PRECEDENCE.indexOf(continuity.reason)),
  Order.mapInput(Order.reverse(Order.boolean), ({ continuity }) => continuity.isFavourite),
  Order.mapInput(Order.reverse(Order.number), ({ lastParticipatedAt }) => lastParticipatedAt),
]);

const byParticipation = Order.mapInput(
  Order.reverse(Order.number),
  ({ lastParticipatedAt }: CandidateRow) => lastParticipatedAt,
);

export const rankUnfinishedConversations = ({
  rows,
  favouriteIds,
  memory,
  now,
}: RankUnfinishedOptions) => {
  const windowStart = now - Duration.toMillis(CONTINUITY_WINDOW);
  const candidates = Array.filterMap(rows, (row) => {
    if (row.lastMessageAt < windowStart) return Option.none();
    if (
      isConversationDismissed({ memory, conversationId: row.id, lastMessageAt: row.lastMessageAt })
    )
      return Option.none();

    return Option.some(toCandidateRow(row, favouriteIds));
  });

  const qualified = Array.filterMap(candidates, ({ fields, reason, lastParticipatedAt }) =>
    Option.map(reason, (name) => ({
      continuity: { ...fields, reason: name },
      lastParticipatedAt,
    })),
  );
  const ranked = Array.take(Array.sort(qualified, byContinuity), CONTINUITY_ROW_CAP);
  const recents = pipe(
    Array.filter(candidates, ({ reason }) => Option.isNone(reason)),
    Array.sort(byParticipation),
    Array.take(CONTINUITY_ROW_CAP - ranked.length),
    Array.map(({ fields }): ContinuityRow => ({ ...fields, reason: "recent" })),
  );

  return {
    rows: [...Array.map(ranked, ({ continuity }) => continuity), ...recents],
    hasMore: qualified.length > CONTINUITY_ROW_CAP,
  };
};
