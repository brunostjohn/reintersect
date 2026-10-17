import type { TabBarItem } from "@/components/tabBar/types";
import type { BarTabRoute } from "@/lib/tabBar/destinations";
import type { TabDestinationKey } from "@/lib/tabBar/types";
import { m } from "@reintersect/copy/messages";
import { Bell, Bot, FileText, House, Inbox, Settings, Shapes, Sticker } from "lucide-react-native";
import { formatNeedsYouBadge } from "@/components/activity/activityBadge";
import { useNeedsYouCount } from "@/components/activity/useNeedsYouCount";
import { useAgentNoun } from "@/hooks/useAgentNoun";
import { useCircleChatEnabled } from "@/hooks/useCircleChatFlag";
import { useUnreadCounts } from "@/hooks/useUnreadCounts";
import { formatTabBadge, TAB_MENU_ROUTES, TAB_ROUTES } from "@/lib/tabBar/destinations";

export const BAR_TAB_DESTINATIONS = {
  "(home)": "home",
  "(inbox)": "inbox",
  "(agents)": "agents",
} as const satisfies Record<BarTabRoute, TabDestinationKey>;

export const useInboxDestination = () => {
  const activityOn = useCircleChatEnabled();
  const { total } = useUnreadCounts();
  const needsYou = useNeedsYouCount(activityOn);

  if (activityOn) {
    return {
      label: m.activity_title(),
      icon: Bell,
      nativeIcon: "bell",
      badge: formatNeedsYouBadge(needsYou),
    } as const;
  }

  return {
    label: m.mobile_home_inbox(),
    icon: Inbox,
    nativeIcon: "inbox",
    badge: formatTabBadge(total),
  } as const;
};

export const useTabDestinations = () => {
  const inbox = useInboxDestination();
  const agentNoun = useAgentNoun();

  return {
    home: {
      id: "home",
      label: m.sidebar_nav_home(),
      testID: "tab-home",
      visual: { type: "icon", icon: House },
      nativeIcon: "house",
      target: { type: "tab", route: TAB_ROUTES.home },
    },
    inbox: {
      id: "inbox",
      label: inbox.label,
      testID: "tab-inbox",
      visual: { type: "icon", icon: inbox.icon },
      nativeIcon: inbox.nativeIcon,
      target: { type: "tab", route: TAB_ROUTES.inbox },
      badge: inbox.badge,
    },
    agents: {
      id: "agents",
      label: agentNoun.titlePlural,
      testID: "tab-agents",
      visual: { type: "icon", icon: Bot },
      nativeIcon: "bot",
      target: { type: "tab", route: TAB_ROUTES.agents },
    },
    allCircles: {
      id: "allCircles",
      label: m.common_labels_circles(),
      testID: "tab-allCircles",
      visual: { type: "icon", icon: Shapes },
      target: { type: "link", path: TAB_MENU_ROUTES.allCircles },
    },
    allPeople: {
      id: "allPeople",
      label: m.common_labels_people(),
      testID: "tab-allPeople",
      visual: { type: "icon", icon: Sticker },
      target: { type: "link", path: TAB_MENU_ROUTES.allPeople },
    },
    drafts: {
      id: "drafts",
      label: m.common_labels_drafts(),
      testID: "tab-drafts",
      visual: { type: "icon", icon: FileText },
      target: { type: "link", path: TAB_MENU_ROUTES.drafts },
    },
    settings: {
      id: "settings",
      label: m.common_labels_settings(),
      testID: "tab-settings",
      visual: { type: "icon", icon: Settings },
      target: { type: "link", path: TAB_MENU_ROUTES.settings },
    },
  } satisfies Record<TabDestinationKey, TabBarItem>;
};
