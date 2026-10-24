import type { PublicLinkSource } from "@reintersect/effect/publicLinks";
import type { ReactElement } from "react";
import type { SharedValue } from "react-native-reanimated";
import type { ConversationCard } from "@/components/chat/model/cardTypes";
import type { ConversationMenuCard } from "@/components/circleChat/corrections/correctionMenuItems";
import type { ConversationCorrections } from "@/components/circleChat/corrections/useConversationCorrections";
import type { Circle } from "@/components/circles/circleContext";
import type { NativeMenuItem } from "@/components/native/types";
import type { Post } from "@/components/posts/postContext";
import type { PaneStore } from "./paneStore";
import { m } from "@reintersect/copy/messages";
import { plainTextFromContent } from "@reintersect/tiptap/isomorphic";
import { Stack, useRouter } from "expo-router";
import { memo, useState } from "react";
import { useSharedValue } from "react-native-reanimated";
import { messageContent } from "@/components/chat/model/rowContent";
import { renderToolbarMenuItems } from "@/components/circleChat/toolbarMenuItems";
import { NATIVE_ICONS } from "@/lib/nativeIcons.generated";
import { PaneHeaderPill } from "./PaneHeaderPill";
import { createPaneStore } from "./paneStore";
import { usePaneActionItems } from "./usePaneActionItems";
import { usePaneMenu } from "./usePaneMenu";

type PaneToolbarCard = ConversationMenuCard & Pick<ConversationCard, "titleSource">;

type PaneMenuGroups = ReadonlyArray<ReadonlyArray<NativeMenuItem>>;

interface PaneToolbarChrome {
  readonly circleEmoji: Circle["emoji"];
  readonly circleName: Circle["name"];
  readonly teamSlug: string;
  readonly leading: ReadonlyArray<ReactElement>;
}

interface PaneToolbarLiveProps extends PaneToolbarChrome {
  readonly teamId: string;
  readonly post: Post | undefined;
  readonly publicSource: PublicLinkSource | undefined;
  readonly card: PaneToolbarCard;
  readonly hasDecision: boolean;
  readonly correctionItems: ConversationCorrections["itemsFor"];
  readonly swap: SharedValue<number>;
  readonly cover: PaneStore<boolean>;
}

interface PaneToolbarSeedProps extends PaneToolbarChrome {
  readonly card: undefined;
}

export type PaneToolbarProps = PaneToolbarLiveProps | PaneToolbarSeedProps;

interface PaneToolbarFrameProps extends PaneToolbarChrome {
  readonly card: PaneToolbarCard | undefined;
  readonly swap: SharedValue<number>;
  readonly cover: PaneStore<boolean>;
  readonly groups: PaneMenuGroups;
}

const NO_GROUPS: PaneMenuGroups = [];

const PaneToolbarFrame = ({
  circleEmoji,
  circleName,
  teamSlug,
  leading,
  card,
  swap,
  cover,
  groups,
}: PaneToolbarFrameProps) => {
  const router = useRouter();

  return (
    <>
      <PaneHeaderPill
        circleEmoji={circleEmoji}
        circleName={circleName}
        card={card}
        trailingActions={leading.length + 1}
        swap={swap}
        cover={cover}
        onPress={() =>
          router.dismissTo({ pathname: "/circle/[slug]", params: { slug: teamSlug, view: "chat" } })
        }
      />
      <Stack.Toolbar placement="right">
        {leading}
        <Stack.Toolbar.Menu
          icon={NATIVE_ICONS.ellipsis}
          iconRenderingMode="template"
          accessibilityLabel={m.common_a11y_conversation_actions()}
          disabled={groups.length === 0}
        >
          {groups.map((group) => (
            <Stack.Toolbar.Menu key={group.map(({ label }) => label).join("|")} inline>
              {renderToolbarMenuItems(group)}
            </Stack.Toolbar.Menu>
          ))}
        </Stack.Toolbar.Menu>
      </Stack.Toolbar>
    </>
  );
};

const PaneToolbarLive = ({
  teamId,
  post,
  publicSource,
  card,
  hasDecision,
  correctionItems,
  ...frame
}: PaneToolbarLiveProps) => {
  const { teamSlug } = frame;
  const actions = usePaneActionItems({ post, postId: card.postId, teamId, teamSlug });
  const menu = usePaneMenu({ post, teamSlug, publicSource });
  const groups = [actions, correctionItems({ card, hasDecision }), ...menu];

  return (
    <PaneToolbarFrame {...frame} card={card} groups={groups.filter((group) => group.length > 0)} />
  );
};

const PaneToolbarSeed = (chrome: PaneToolbarSeedProps) => {
  const swap = useSharedValue(0);
  const [cover] = useState(() => createPaneStore(false));

  return <PaneToolbarFrame {...chrome} swap={swap} cover={cover} groups={NO_GROUPS} />;
};

const PaneToolbarView = (props: PaneToolbarProps) =>
  props.card === undefined ? <PaneToolbarSeed {...props} /> : <PaneToolbarLive {...props} />;

const menuText = ({ content }: Post) => plainTextFromContent(messageContent(content));

const sameMenuPost = (prev: Post | undefined, next: Post | undefined) => {
  if (prev === next) return true;
  if (prev === undefined || next === undefined) return false;

  return (
    prev.id === next.id &&
    prev.teamId === next.teamId &&
    prev.fromChat === next.fromChat &&
    prev.appStreamId === next.appStreamId &&
    prev.promotedAt === next.promotedAt &&
    prev.subscribers?.notificationPreference === next.subscribers?.notificationPreference &&
    (prev.content === next.content || menuText(prev) === menuText(next))
  );
};

const sameMenuCard = (prev: PaneToolbarCard, next: PaneToolbarCard) =>
  prev === next ||
  (prev.postId === next.postId &&
    prev.kind === next.kind &&
    prev.title === next.title &&
    prev.titleSource === next.titleSource &&
    prev.status.phase === next.status.phase &&
    prev.status.engaged === next.status.engaged &&
    prev.status.circleStatusId === next.status.circleStatusId &&
    prev.status.icon === next.status.icon);

const sameSource = (prev: PublicLinkSource | undefined, next: PublicLinkSource | undefined) => {
  if (prev === next) return true;
  if (prev === undefined || next === undefined) return false;

  const keys = Object.keys(prev);

  return (
    keys.length === Object.keys(next).length &&
    keys.every((key) => Object.is(Reflect.get(prev, key), Reflect.get(next, key)))
  );
};

const sameChrome = (prev: PaneToolbarChrome, next: PaneToolbarChrome) =>
  prev.circleEmoji === next.circleEmoji &&
  prev.circleName === next.circleName &&
  prev.teamSlug === next.teamSlug &&
  prev.leading === next.leading;

const samePaneToolbarProps = (prev: PaneToolbarProps, next: PaneToolbarProps) => {
  if (prev.card === undefined || next.card === undefined) {
    return prev.card === next.card && sameChrome(prev, next);
  }

  return (
    sameChrome(prev, next) &&
    prev.teamId === next.teamId &&
    prev.hasDecision === next.hasDecision &&
    prev.correctionItems === next.correctionItems &&
    prev.swap === next.swap &&
    prev.cover === next.cover &&
    sameMenuCard(prev.card, next.card) &&
    sameSource(prev.publicSource, next.publicSource) &&
    sameMenuPost(prev.post, next.post)
  );
};

export const PaneToolbar = memo(PaneToolbarView, samePaneToolbarProps);
