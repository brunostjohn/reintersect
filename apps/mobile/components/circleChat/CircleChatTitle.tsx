import type { ActivityEntry } from "@/components/activity/types";
import type { NativeMenuItem } from "@/components/native/types";
import type { CircleChatView } from "./circleChatViews";
import { m } from "@reintersect/copy/messages";
import { ActivityReasonMark } from "@/components/activity/ActivityGlyphs";
import { reasonText } from "@/components/activity/activityReasons";
import { HeaderPillText, HeaderTitlePill } from "@/components/native/HeaderTitlePill";
import { CIRCLE_VIEW_ITEMS } from "./circleChatViews";

interface TitleDetailOptions {
  readonly view: CircleChatView;
  readonly activity: ActivityEntry | undefined;
}

const titleDetail = ({ view, activity }: TitleDetailOptions) => {
  if (activity !== undefined) {
    return (
      <HeaderPillText glyph={<ActivityReasonMark entry={activity} />} text={reasonText(activity)} />
    );
  }
  if (view === "chat") return undefined;

  return <HeaderPillText text={CIRCLE_VIEW_ITEMS[view].label()} fixed />;
};

export interface CircleChatTitleProps {
  readonly emoji: string;
  readonly name: string;
  readonly view: CircleChatView;
  readonly items: ReadonlyArray<NativeMenuItem>;
  readonly activity?: ActivityEntry;
  readonly trailingActions: number;
}

export const CircleChatTitle = ({
  emoji,
  name,
  view,
  items,
  activity,
  trailingActions,
}: CircleChatTitleProps) => (
  <HeaderTitlePill
    testID="circleChatTitle"
    emoji={emoji}
    name={name}
    detail={titleDetail({ view, activity })}
    menu={items}
    trailingActions={trailingActions}
    accessibilityHint={m.circle_chat_shell_nav_toggle({ name })}
    accessibilityValue={
      activity === undefined ? CIRCLE_VIEW_ITEMS[view].label() : reasonText(activity)
    }
  />
);
