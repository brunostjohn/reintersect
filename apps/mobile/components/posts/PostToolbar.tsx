import type { JSONContent } from "@tiptap/core";
import type { NativeDropdownItem } from "@/components/menus/NativeDropdown";
import type { Post } from "@/components/posts/postContext";
import { createId } from "@paralleldrive/cuid2";
import { m } from "@reintersect/copy/messages";
import { useQuery, useZero } from "@reintersect/database/zero/react";
import { mutators, queries } from "@reintersect/zero";
import { Stack, useRouter } from "expo-router";
import { useConversationCallItems } from "@/components/calls/useConversationCallItems";
import { HeaderTitlePill } from "@/components/native/HeaderTitlePill";
import { usePostMenu } from "@/components/posts/PostBlock";
import { usePostDecision } from "@/components/posts/PostDecisionProvider";
import { usePostExecute, usePostExecuteAgentName } from "@/components/posts/PostExecuteSheet";
import { isInCircle, useOptionalPost } from "@/components/posts/postContext";
import { postPublicLinkSource } from "@/components/posts/postPublicLinkSource";
import { useAgentNoun } from "@/hooks/useAgentNoun";
import { haptics } from "@/lib/haptics";
import { useMyMemberId } from "@/lib/member";
import { NATIVE_ICONS } from "@/lib/nativeIcons.generated";
import { runMutation } from "@/lib/runMutation";

export interface PostToolbarProps {
  postId: string;
}

const usePostSubscriptionToggle = (post: Post | undefined) => {
  const z = useZero();
  const isSubscribed = post?.subscribers?.notificationPreference === "following";

  const toggle = () => {
    if (post === undefined) return;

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

interface ConversationActionOptions {
  readonly post: Post | undefined;
  readonly postId: string;
  readonly team: Post["team"];
}

const useConversationActionItems = ({ post, postId, team }: ConversationActionOptions) => {
  const execute = usePostExecute();
  const agentName = usePostExecuteAgentName();
  const decisions = usePostDecision();
  const agentNoun = useAgentNoun();
  const inCircle = post !== undefined && isInCircle(post);
  const callItems = useConversationCallItems({
    postId,
    teamId: post?.teamId ?? team?.id ?? "",
    source: "floating_header",
    teamSlug: team?.slug ?? "",
  });

  const decideItem: NativeDropdownItem = {
    disabled: decisions.running,
    icon: "gavel",
    label: decisions.decided
      ? m.circles_post_actions_update_decision()
      : m.circles_resolve_action(),
    onPress: () => decisions.open("decide"),
  };
  const executeItem: NativeDropdownItem = {
    icon: "bot",
    label: agentName
      ? m.circles_execute_with_agent({ agent: agentName })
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

export const PostToolbar = ({ postId }: PostToolbarProps) => {
  const router = useRouter();
  const post = useOptionalPost();
  const [reference] = useQuery(queries.posts.reference({ postId }));
  const team = post?.team ?? (reference?.id === postId ? reference.team : undefined);
  const myMemberId = useMyMemberId();
  const subscription = usePostSubscriptionToggle(post);
  const conversationItems = useConversationActionItems({ post, postId, team });
  const menu = usePostMenu({
    content: post?.content as JSONContent | undefined,
    currentActivityId: post?.feedEvent?.activitySortPath,
    isMine: post !== undefined && post.authorId === myMemberId,
    isSubscribed: subscription.isSubscribed,
    isUnread: post?.subscribers?.hasUnreadActivity === true,
    onDeleted: () => router.back(),
    postId,
    publicLink:
      post === undefined ? undefined : { source: postPublicLinkSource(post), entry: "post_menu" },
    teamSlug: team?.slug,
    title: post?.title as JSONContent | undefined,
  });
  const share = asSubmenu({ icon: "share", items: menu.share, label: m.common_actions_share() });
  const groups = [menu.edit, share, conversationItems, menu.state, menu.destructive].filter(
    (group) => group.length > 0,
  );
  const ready = post !== undefined;

  return (
    <>
      {team ? (
        <HeaderTitlePill
          testID="postCircleTitle"
          emoji={team.emoji ?? undefined}
          name={team.name}
          trailingActions={2}
          onPress={() =>
            router.dismissTo({ pathname: "/circle/[slug]", params: { slug: team.slug } })
          }
        />
      ) : (
        <Stack.Screen options={{ title: "" }} />
      )}
      <Stack.Toolbar placement="right">
        <Stack.Toolbar.Button
          icon={NATIVE_ICONS[subscription.isSubscribed ? "bell" : "bell-off"]}
          iconRenderingMode="template"
          accessibilityLabel={
            subscription.isSubscribed
              ? m.mobile_posts_postheader_unsubscribe_from_this_conversation()
              : m.mobile_posts_postheader_subscribe_to_this_conversation()
          }
          disabled={!ready}
          onPress={subscription.toggle}
        />
        <Stack.Toolbar.Menu
          icon={NATIVE_ICONS.ellipsis}
          iconRenderingMode="template"
          accessibilityLabel={m.common_a11y_more_options()}
          disabled={!ready || groups.length === 0}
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
