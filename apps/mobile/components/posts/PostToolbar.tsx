import type { NativeDropdownItem } from "@/components/menus/NativeDropdown";
import { createId } from "@paralleldrive/cuid2";
import { m } from "@reintersect/copy/messages";
import { useZero } from "@reintersect/database/zero/react";
import { mutators } from "@reintersect/zero";
import { Stack } from "expo-router";
import { useConversationCallItems } from "@/components/calls/useConversationCallItems";
import { usePostDecision } from "@/components/posts/PostDecisionProvider";
import { usePostExecute } from "@/components/posts/PostExecuteSheet";
import { isInCircle, usePost } from "@/components/posts/postContext";
import { useAgentNoun } from "@/hooks/useAgentNoun";
import { haptics } from "@/lib/haptics";
import { NATIVE_ICONS } from "@/lib/nativeIcons.generated";
import { runMutation } from "@/lib/runMutation";

export interface PostToolbarMenu {
  edit: readonly NativeDropdownItem[];
  share: readonly NativeDropdownItem[];
  state: readonly NativeDropdownItem[];
  destructive: readonly NativeDropdownItem[];
}

export interface PostToolbarProps {
  menu: PostToolbarMenu;
}

const usePostSubscriptionToggle = () => {
  const z = useZero();
  const { post } = usePost();
  const preference = post.subscribers?.notificationPreference;
  const isSubscribed = preference === "following";

  const toggle = () => {
    haptics.select();
    runMutation(
      z.mutate(
        mutators.post.setNotificationPreference({
          id: createId(),
          notificationPreference: isSubscribed ? "muted" : "following",
          postId: post.id,
        }),
      ),
    );
  };

  return { isSubscribed, toggle };
};

interface SubmenuOptions {
  icon: NonNullable<NativeDropdownItem["icon"]>;
  items: readonly NativeDropdownItem[];
  label: string;
}

const asSubmenu = ({ icon, items, label }: SubmenuOptions): NativeDropdownItem[] =>
  items.length > 1 ? [{ icon, label, submenu: items }] : [...items];

const renderMenuItem = (item: NativeDropdownItem) =>
  item.submenu ? (
    <Stack.Toolbar.Menu
      key={item.label}
      title={item.label}
      icon={item.icon ? NATIVE_ICONS[item.icon] : undefined}
      iconRenderingMode="template"
    >
      {item.submenu.map(renderMenuItem)}
    </Stack.Toolbar.Menu>
  ) : (
    <Stack.Toolbar.MenuAction
      key={item.label}
      icon={item.icon ? NATIVE_ICONS[item.icon] : undefined}
      iconRenderingMode="template"
      destructive={item.destructive}
      disabled={item.disabled}
      onPress={item.onPress}
    >
      {item.label}
    </Stack.Toolbar.MenuAction>
  );

const useConversationActionItems = () => {
  const { post } = usePost();
  const execute = usePostExecute();
  const decisions = usePostDecision();
  const agentNoun = useAgentNoun();
  const inCircle = isInCircle(post);
  const callItems = useConversationCallItems({
    postId: post.id,
    teamId: post.teamId,
    source: "floating_header",
    teamSlug: post.team?.slug ?? "",
  });

  const decideItem: NativeDropdownItem = {
    disabled: decisions.pending || decisions.running,
    icon: "gavel",
    label: decisions.decided
      ? m.circles_post_actions_update_decision()
      : m.circles_resolve_action(),
    onPress: () => decisions.open("decide"),
  };
  const executeItem: NativeDropdownItem = {
    icon: "bot",
    label: execute.agentName
      ? m.circles_execute_with_agent({ agent: execute.agentName })
      : m.circles_execute_with_noun({ noun: agentNoun.title }),
    onPress: () => execute.open({ source: "dropdown" }),
  };

  const items: NativeDropdownItem[] = inCircle
    ? [
        ...(decisions.available ? [decideItem] : []),
        ...(execute.available ? [executeItem] : []),
        ...asSubmenu({ icon: "phone", items: callItems, label: m.mobile_posts_menu_call() }),
      ]
    : [];

  return items;
};

export const PostToolbar = ({ menu }: PostToolbarProps) => {
  const { post } = usePost();
  const subscription = usePostSubscriptionToggle();
  const conversationItems = useConversationActionItems();
  const share = asSubmenu({ icon: "share", items: menu.share, label: m.common_actions_share() });
  const groups = [menu.edit, share, conversationItems, menu.state, menu.destructive].filter(
    (group) => group.length > 0,
  );
  const title = [post.team?.emoji, post.team?.name].filter(Boolean).join(" ");

  return (
    <>
      <Stack.Screen options={{ title }} />
      <Stack.Toolbar placement="right">
        <Stack.Toolbar.Button
          icon={NATIVE_ICONS[subscription.isSubscribed ? "bell" : "bell-off"]}
          iconRenderingMode="template"
          accessibilityLabel={
            subscription.isSubscribed
              ? m.mobile_posts_postheader_unsubscribe_from_this_conversation()
              : m.mobile_posts_postheader_subscribe_to_this_conversation()
          }
          onPress={subscription.toggle}
        />
        <Stack.Toolbar.Menu
          icon={NATIVE_ICONS.ellipsis}
          iconRenderingMode="template"
          accessibilityLabel={m.common_a11y_more_options()}
        >
          {groups.map((group) => (
            <Stack.Toolbar.Menu key={group.map((item) => item.label).join("|")} inline>
              {group.map(renderMenuItem)}
            </Stack.Toolbar.Menu>
          ))}
        </Stack.Toolbar.Menu>
      </Stack.Toolbar>
    </>
  );
};
