import type { CallEcho, CallLiveItem, CallLiveItemKind } from "$lib/components/calls/types";
import CircleArrowRight from "@lucide/svelte/icons/circle-arrow-right";
import Handshake from "@lucide/svelte/icons/handshake";
import ListPlus from "@lucide/svelte/icons/list-plus";
import NotebookPen from "@lucide/svelte/icons/notebook-pen";
import { m } from "@reintersect/copy/messages";
import { Array, Match, Order } from "effect";

const DAY_MS = 86_400_000;
const WEEKDAY_HORIZON_DAYS = 6;

const TIME = new Intl.DateTimeFormat(undefined, { hour: "numeric", minute: "2-digit" });
const WEEKDAY = new Intl.DateTimeFormat(undefined, { weekday: "short" });
const DATE = new Intl.DateTimeFormat(undefined, { month: "short", day: "numeric" });

export const ITEM_TINT: Readonly<Record<CallLiveItemKind, string>> = {
  note: "text-amber-600 dark:text-amber-400",
  action: "text-sky-600 dark:text-sky-400",
  ask: "text-teal-600 dark:text-teal-400",
  agreement: "text-emerald-600 dark:text-emerald-400",
};

const newestFirst = Order.reverse(
  Order.combine(
    Order.mapInput(Order.number, (item: CallLiveItem) => item.atMs),
    Order.mapInput(Order.number, (item: CallLiveItem) => item.seq),
  ),
);

export const openItems = (items: readonly CallLiveItem[]) =>
  Array.sort(
    Array.filter(items, (item) => item.status === "open"),
    newestFirst,
  );

export const itemGlyph = (kind: CallLiveItemKind) =>
  Match.value(kind).pipe(
    Match.when("note", () => NotebookPen),
    Match.when("action", () => CircleArrowRight),
    Match.when("ask", () => ListPlus),
    Match.when("agreement", () => Handshake),
    Match.exhaustive,
  );

export const itemKindLabel = (kind: CallLiveItemKind) =>
  Match.value(kind).pipe(
    Match.when("action", () => m.calls_panel_context_item_kind_action()),
    Match.when("ask", () => m.calls_panel_echo_kind_request()),
    Match.orElse(() => null),
  );

export const itemLead = (item: CallLiveItem) =>
  Match.value(item.kind).pipe(
    Match.when("note", () =>
      item.addresseeName === null
        ? m.calls_panel_context_item_note_from({ speaker: item.speakerName })
        : m.calls_panel_context_item_note_for({
            name: item.addresseeName,
            speaker: item.speakerName,
          }),
    ),
    Match.when("agreement", () => m.calls_panel_context_item_agreed()),
    Match.orElse(() => item.ownerName ?? m.calls_panel_context_item_anyone()),
  );

export interface ItemDoItOptions {
  readonly item: CallLiveItem;
  readonly viewerMemberId: string | null;
}

export const canDoItem = ({ item, viewerMemberId }: ItemDoItOptions) =>
  Match.value(item.kind).pipe(
    Match.when("ask", () => true),
    Match.when(
      "action",
      () =>
        item.ownerIdentity === null ||
        (viewerMemberId !== null && item.ownerMemberId === viewerMemberId),
    ),
    Match.orElse(() => false),
  );

export const itemDoItEcho = (item: CallLiveItem): CallEcho => ({
  id: item.id,
  kind: "request",
  text: item.text,
  quote: item.quote,
  permalink: null,
  observedAt: item.createdAt,
  sourceLabel: null,
  memberId: item.ownerMemberId,
  action: "doIt",
  atMs: item.atMs,
});

const localDay = (ms: number) => {
  const date = new Date(ms);

  return Math.round(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) / DAY_MS);
};

export interface ReachesLabelOptions {
  readonly name: string;
  readonly reachesAt: number;
  readonly nowMs: number;
}

export const reachesLabel = ({ name, reachesAt, nowMs }: ReachesLabelOptions) => {
  const time = TIME.format(reachesAt);
  const daysAway = localDay(reachesAt) - localDay(nowMs);

  if (daysAway === 0) return m.calls_panel_context_item_reaches_today({ name, time });
  if (daysAway === 1) return m.calls_panel_context_item_reaches_tomorrow({ name, time });

  const day = daysAway > 1 && daysAway <= WEEKDAY_HORIZON_DAYS ? WEEKDAY : DATE;

  return m.calls_panel_context_item_reaches_day({ name, day: day.format(reachesAt), time });
};

export const noteReaches = (item: CallLiveItem, nowMs: number) =>
  item.kind === "note" && item.reachesAt !== null && item.addresseeName !== null
    ? reachesLabel({ name: item.addresseeName, reachesAt: item.reachesAt, nowMs })
    : null;
