import { m } from "@reintersect/copy/messages";
import { useNavigation, useRoute, useSegments } from "expo-router";
import { TabActions } from "expo-router/react-navigation";
import { NativeTabs, NativeTabTrigger } from "expo-router/unstable-native-tabs";
import { CircleComposeAccessory } from "@/components/CircleComposeAccessory";
import { useAgentNoun } from "@/hooks/useAgentNoun";
import { useTheme } from "@/hooks/useTheme";
import { useUnreadCounts } from "@/hooks/useUnreadCounts";
import { NATIVE_ICONS } from "@/lib/nativeIcons.generated";

export default function TabsLayout() {
  const navigation = useNavigation();
  const route = useRoute();
  const segments = useSegments() as readonly string[];
  const inCircle = segments.includes("circle") && segments.at(-1) === "[slug]";
  const { total: unreadCount } = useUnreadCounts();
  const agentNoun = useAgentNoun();
  const theme = useTheme();
  const unreadBadge = unreadCount > 99 ? "99+" : String(unreadCount);

  const followNativeTab = (name: string) => ({
    onDidAppear: () => {
      const tabs = navigation.getState()?.routes.find((entry) => entry.key === route.key)?.state;
      if (tabs?.key === undefined || tabs.routes[tabs.index ?? 0]?.name === name) return;
      navigation.dispatch({ ...TabActions.jumpTo(name), target: tabs.key });
    },
  });

  return (
    <NativeTabs tintColor={theme.foreground}>
      {inCircle ? (
        <NativeTabs.BottomAccessory>
          <CircleComposeAccessory />
        </NativeTabs.BottomAccessory>
      ) : null}
      <NativeTabs.Trigger name="(home)" unstable_nativeProps={followNativeTab("(home)")}>
        <NativeTabTrigger.Label>{m.sidebar_nav_home()}</NativeTabTrigger.Label>
        <NativeTabs.Trigger.Icon src={NATIVE_ICONS.house} renderingMode="template" />
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="(inbox)" unstable_nativeProps={followNativeTab("(inbox)")}>
        <NativeTabTrigger.Label>{m.mobile_home_inbox()}</NativeTabTrigger.Label>
        <NativeTabs.Trigger.Icon src={NATIVE_ICONS.inbox} renderingMode="template" />
        <NativeTabs.Trigger.Badge hidden={unreadCount === 0}>
          {unreadCount === 0 ? "" : unreadBadge}
        </NativeTabs.Trigger.Badge>
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="(agents)" unstable_nativeProps={followNativeTab("(agents)")}>
        <NativeTabTrigger.Label>{agentNoun.titlePlural}</NativeTabTrigger.Label>
        <NativeTabs.Trigger.Icon src={NATIVE_ICONS.bot} renderingMode="template" />
      </NativeTabs.Trigger>
      <NativeTabs.Trigger
        name="(search)"
        role="search"
        unstable_nativeProps={followNativeTab("(search)")}
      >
        <NativeTabs.Trigger.Label>{m.common_actions_search()}</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon src={NATIVE_ICONS.search} renderingMode="template" />
      </NativeTabs.Trigger>
    </NativeTabs>
  );
}
