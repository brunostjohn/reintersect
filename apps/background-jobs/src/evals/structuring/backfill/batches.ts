import type { ChatMessage } from "@reintersect/chat-structuring/contract";
import type { LabelEntry } from "@reintersect/chat-structuring/simulate";
import type { BackfillAnswer } from "#evals/structuring/backfill/types";
import { SMALLTALK } from "@reintersect/chat-structuring/contract";
import { conversationOf } from "@reintersect/chat-structuring/simulate";
import { Array, Duration, HashSet, Option, Order } from "effect";
import { STRUCTURE_WEEK, STRUCTURE_WINDOW } from "#chatImport/structure/constants";
import { weekWindow } from "#chatImport/structure/state";

const WEEK_MS = Duration.toMillis(STRUCTURE_WEEK);

const MAX_WEEKS = Math.ceil(Duration.toMillis(STRUCTURE_WINDOW) / WEEK_MS);

export const createdAtMs = ({ createdAt }: ChatMessage) => Date.parse(createdAt);

export const oldestFirst = Order.combine(
  Order.mapInput(Order.number, createdAtMs),
  Order.mapInput(Order.string, ({ id }: ChatMessage) => id),
);

export interface BackfillWeeksOptions {
  readonly anchorAtMs: number;
  readonly oldestAtMs: number;
}

export const backfillWeeks = ({ anchorAtMs, oldestAtMs }: BackfillWeeksOptions) =>
  Math.min(MAX_WEEKS, Math.max(1, Math.ceil((anchorAtMs - oldestAtMs + 1) / WEEK_MS)));

export interface NextTargetsOptions {
  readonly messages: ReadonlyArray<ChatMessage>;
  readonly attempted: HashSet.HashSet<string>;
  readonly anchorAtMs: number;
  readonly week: number;
  readonly batch: number;
}

export const nextTargets = ({
  messages,
  attempted,
  anchorAtMs,
  week,
  batch,
}: NextTargetsOptions) => {
  const { after, through } = weekWindow({ anchorAtMs, week });
  const open = ({ id }: ChatMessage) => !HashSet.has(attempted, id);
  const inWeek = (message: ChatMessage) =>
    createdAtMs(message) > after.getTime() && createdAtMs(message) <= through.getTime();
  const loaded = Array.take(
    Array.filter(messages, (message) => open(message) && inWeek(message)),
    batch,
  );
  const loadedIds = HashSet.fromIterable(Array.map(loaded, ({ id }) => id));
  const parentIds = HashSet.fromIterable(
    Array.filterMap(loaded, ({ replyToId }) =>
      Option.filter(Option.fromNullable(replyToId), (id) => !HashSet.has(loadedIds, id)),
    ),
  );
  const parents = Array.filter(
    messages,
    (message) => HashSet.has(parentIds, message.id) && open(message),
  );

  return Array.sort([...parents, ...loaded], oldestFirst);
};

export const unsettledOf = (answer: BackfillAnswer, targetIds: ReadonlyArray<string>) => {
  const placed = HashSet.fromIterable(
    Array.map(answer.result.placements, ({ messageId }) => messageId),
  );
  const flagged = HashSet.fromIterable([...answer.failedIds, ...answer.result.escalated]);

  return Array.filter(targetIds, (id) => HashSet.has(flagged, id) || !HashSet.has(placed, id));
};

export interface RecheckTargetsOptions {
  readonly messages: ReadonlyArray<ChatMessage>;
  readonly unsettled: ReadonlyArray<string>;
  readonly labels: ReadonlyMap<string, LabelEntry>;
  readonly batch: number;
}

export const filedInConversation = (labels: ReadonlyMap<string, LabelEntry>, id: string) =>
  Option.exists(conversationOf(labels, id), (conversation) => conversation !== SMALLTALK);

export const recheckTargets = ({ messages, unsettled, labels, batch }: RecheckTargetsOptions) => {
  const wanted = HashSet.fromIterable(Array.take(Array.dedupe(unsettled), batch));

  return Array.filter(
    messages,
    ({ id }) => HashSet.has(wanted, id) && !filedInConversation(labels, id),
  );
};
