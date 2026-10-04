import type { ChainRow, ReplyChain } from "#chatImport/replyChains/types";
import { Array, HashMap, Option, Order, pipe, Record } from "effect";
import { threadIdOf } from "#chatImport/threadId";

const byTime = Order.combine(
  Order.mapInput(Order.Date, (row: ChainRow) => row.createdAt),
  Order.mapInput(Order.string, (row: ChainRow) => row.id),
);

const isNode = (row: ChainRow) => row.kind === "message" && row.human;

const isAttachableStarter = (row: ChainRow) =>
  row.kind === "threadParent" && row.human && !row.promoted;

const isUntouched = (row: ChainRow) => !row.promoted && row.chainThreadId === null;

const isCandidate = ({ root, members, threadStarter }: ReplyChain) =>
  !root.checked &&
  Array.every(members, isUntouched) &&
  (Option.isSome(threadStarter) || members.length > 1);

export const buildReplyChains = (rows: ReadonlyArray<ChainRow>) => {
  const bySource = HashMap.fromIterable(
    Array.map(rows, (row) => [row.sourceMessageId, row] as const),
  );
  const targetOf = (row: ChainRow) =>
    Option.flatMap(Option.fromNullable(row.replyToSourceMessageId), (id) =>
      HashMap.get(bySource, id),
    );
  const parentOf = (row: ChainRow) =>
    Option.filter(targetOf(row), (target) => isNode(target) && byTime(target, row) < 0);
  const nodes = pipe(HashMap.toValues(bySource), Array.filter(isNode), Array.sort(byTime));
  const roots = Array.reduce(nodes, HashMap.empty<string, string>(), (known, node) =>
    HashMap.set(
      known,
      node.sourceMessageId,
      Option.match(parentOf(node), {
        onNone: () => node.sourceMessageId,
        onSome: (parent) =>
          Option.getOrElse(
            HashMap.get(known, parent.sourceMessageId),
            () => parent.sourceMessageId,
          ),
      }),
    ),
  );
  const rootOf = (node: ChainRow) =>
    Option.getOrElse(HashMap.get(roots, node.sourceMessageId), () => node.sourceMessageId);
  const members = Array.groupBy(nodes, rootOf);

  return pipe(
    nodes,
    Array.filter((node) => rootOf(node) === node.sourceMessageId),
    Array.filterMap((root) => {
      const threadStarter = Option.filter(targetOf(root), isAttachableStarter);
      const chain: ReplyChain = {
        root,
        members: Option.getOrElse(Record.get(members, root.sourceMessageId), () => [root]),
        threadStarter,
        chainThreadId: Option.match(threadStarter, {
          onNone: () => root.sourceMessageId,
          onSome: threadIdOf,
        }),
      };

      return Option.liftPredicate(chain, isCandidate);
    }),
  );
};
