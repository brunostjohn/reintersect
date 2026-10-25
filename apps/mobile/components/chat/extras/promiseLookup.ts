import type {
  ChatPromise,
  ChatPromiseLookup,
  PromiseMessageKey,
  PromiseSource,
} from "@/components/chat/model/promises";
import { Array, Option, Order, Record } from "effect";
import { memberAuthor } from "@/components/chat/model/rowLabels";
import { canReopenPromise, promiseMachineChange } from "./promiseMachine";

const chatPromise = (source: PromiseSource, messageId: string, viewerId: string): ChatPromise => {
  const owner = memberAuthor(source.owner, { memberId: source.ownerMemberId, viewerId });

  return {
    id: source.id,
    messageId,
    text: source.text,
    dueAt: source.dueAt,
    ownerName: owner.shortName,
    own: source.ownerMemberId === viewerId,
    state: source.status === "done" || source.status === "dropped" ? source.status : "open",
    machine: promiseMachineChange(source, viewerId),
    canReopen: canReopenPromise(source, viewerId),
    probable: source.probable,
  };
};

interface PromiseLookupOptions {
  readonly rows: ReadonlyArray<PromiseSource>;
  readonly key: PromiseMessageKey;
  readonly viewerId: string;
}

export const chatPromises = ({ rows, key, viewerId }: PromiseLookupOptions) =>
  Array.filterMap(rows, (row) =>
    Option.map(Option.fromNullable(row[key]), (messageId) => chatPromise(row, messageId, viewerId)),
  );

const IN_LINE_ORDER = Order.combine(
  Order.mapInput(Order.number, ({ dueAt }: ChatPromise) => dueAt ?? Number.POSITIVE_INFINITY),
  Order.mapInput(Order.string, ({ id }: ChatPromise) => id),
);

const groupByMessage = (promises: ReadonlyArray<ChatPromise>): ChatPromiseLookup =>
  new Map(
    Record.toEntries(
      Array.groupBy(Array.sort(promises, IN_LINE_ORDER), ({ messageId }) => messageId),
    ),
  );

export const promisesByMessage = (options: PromiseLookupOptions) =>
  groupByMessage(chatPromises(options));

export const withClosedPromises = (
  open: ChatPromiseLookup,
  closed: ReadonlyArray<ChatPromise>,
): ChatPromiseLookup => {
  if (closed.length === 0) return open;

  const shown = Array.dedupeWith(closed, (first, second) => first.id === second.id);
  const closedIds = new Set(Array.map(shown, ({ id }) => id));
  const stillOpen = Array.filter(
    Array.flatten(Array.fromIterable(open.values())),
    ({ id }) => !closedIds.has(id),
  );

  return groupByMessage([...stillOpen, ...shown]);
};
