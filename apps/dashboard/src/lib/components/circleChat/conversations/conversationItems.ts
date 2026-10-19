import type { BoardItem } from "$lib/components/circleChat/board/boardColumns";
import type { CardContext, CardSummarySource } from "$lib/components/circleChat/rowSources";
import { Array, Order } from "effect";
import { conversationCard } from "$lib/components/circleChat/cardRows";

const important = ({ card }: BoardItem) =>
  card.unread === true || card.status.waitingOn.some(({ isViewer }) => isViewer);

const conversationOrder = Order.combineAll<BoardItem>([
  Order.reverse(Order.mapInput(Order.boolean, important)),
  Order.reverse(Order.mapInput(Order.number, ({ card }) => card.lastMessageAt)),
  Order.reverse(Order.mapInput(Order.string, ({ card }) => card.postId)),
]);

export const conversationItems = (rows: ReadonlyArray<CardSummarySource>, context: CardContext) =>
  Array.sort(
    Array.map(
      rows,
      (row): BoardItem => ({
        card: {
          ...conversationCard(row, context),
          unread:
            row.post?.subscribers?.some((subscriber) => subscriber.hasUnreadActivity) ?? false,
        },
        hasDecision: row.post?.currentDecisionId != null,
      }),
    ),
    conversationOrder,
  );
