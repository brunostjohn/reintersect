import type { CircleView } from "@reintersect/effect/schema";
import type { NativeIconName } from "@/lib/nativeIcons.generated";
import { m } from "@reintersect/copy/messages";
import { Array, Option, pipe, Schema } from "effect";

export const NEEDS_ME_COUNT_LIMIT = 10;

export const CIRCLE_CHAT_VIEWS = [
  "chat",
  "conversations",
  "board",
  "table",
  "apps",
] as const satisfies ReadonlyArray<CircleView>;

export type CircleChatView = (typeof CIRCLE_CHAT_VIEWS)[number];

const isCircleChatView = Schema.is(Schema.Literal(...CIRCLE_CHAT_VIEWS));

export const circleChatViewFrom = (
  param: string | ReadonlyArray<string> | undefined,
  fallback: CircleChatView,
) =>
  pipe(
    Array.ensure<string>(param ?? []),
    Array.head,
    Option.filter(isCircleChatView),
    Option.getOrElse(() => fallback),
  );

const CLEARED_VIEW_STATE = {
  message: undefined,
  focusComposer: undefined,
  tab: undefined,
  status: undefined,
  person: undefined,
  stream: undefined,
  q: undefined,
  scope: undefined,
} as const;

export const circleViewSwitchParams = (view: CircleChatView) => ({ ...CLEARED_VIEW_STATE, view });

interface CircleViewItem {
  readonly icon: NativeIconName;
  readonly label: () => string;
}

export const CIRCLE_VIEW_ITEMS: Record<CircleChatView, CircleViewItem> = {
  chat: { icon: "messages-square", label: m.circle_chat_shell_nav_chat },
  conversations: { icon: "rows-3", label: m.circle_chat_shell_nav_conversations },
  board: { icon: "square-kanban", label: m.circle_chat_shell_nav_board },
  table: { icon: "table-2", label: m.circle_chat_shell_nav_table },
  apps: { icon: "blocks", label: m.circles_apps_label },
};

export const needsMeLabel = (count: number) => {
  if (count <= 0) return undefined;

  return count >= NEEDS_ME_COUNT_LIMIT ? `${NEEDS_ME_COUNT_LIMIT - 1}+` : String(count);
};

interface CircleViewMenuOptions {
  readonly current: CircleChatView;
  readonly needsMe: string | undefined;
  readonly onSelect: (view: CircleChatView) => void;
}

export const circleViewMenuItems = ({ current, needsMe, onSelect }: CircleViewMenuOptions) =>
  Array.map(CIRCLE_CHAT_VIEWS, (view) => ({
    label: CIRCLE_VIEW_ITEMS[view].label(),
    icon: CIRCLE_VIEW_ITEMS[view].icon,
    checked: view === current,
    ...(view === "conversations" && needsMe !== undefined
      ? { subtitle: m.circle_chat_shell_waiting_on_you({ count: needsMe }) }
      : {}),
    onPress: () => onSelect(view),
  }));
