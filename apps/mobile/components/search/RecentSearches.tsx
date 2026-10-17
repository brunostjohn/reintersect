import type { LucideIcon } from "lucide-react-native";
import type { RecentTarget, RecentVisual } from "@/components/search/recentTargets";
import type {
  OpenHandlers,
  SearchAction,
  SearchConversationTarget,
} from "@/components/search/types";
import { m } from "@reintersect/copy/messages";
import { Text } from "@reintersect/ui-react-native";
import { Array, Match, Option } from "effect";
import { useRouter } from "expo-router";
import {
  File,
  FileText,
  Film,
  Gavel,
  House,
  Image,
  MessageSquareText,
  Plus,
} from "lucide-react-native";
import { View } from "react-native";
import { AvatarWrapper } from "@/components/AvatarWrapper";
import { Blobatar } from "@/components/Blobatar";
import { Icon } from "@/components/native/Icon";
import { recentTargetOf } from "@/components/search/recentTargets";
import { SearchRow } from "@/components/search/SearchRow";
import { recentItems } from "@/components/search/searchItems";
import { useAgentNoun } from "@/hooks/useAgentNoun";
import { useRecentSearches } from "@/hooks/useRecentSearches";
import { highlightTokens } from "@/lib/meilisearch/highlight";

const RECENT_LIMIT = 5;
const NEW_AGENT_CHAT_BLOBATAR_ID = "ask-the-agent";

const fileIcon = (mimeType: string) => {
  if (mimeType.startsWith("video/")) return Film;
  if (mimeType.startsWith("image/")) return Image;
  return File;
};

const RecentLeading = ({ visual }: { visual: RecentVisual }) =>
  Match.value(visual).pipe(
    Match.discriminatorsExhaustive("kind")({
      agent: ({ id }) => <Blobatar id={id} size={28} />,
      conversation: () => <Icon icon={MessageSquareText} />,
      decision: () => <Icon icon={Gavel} />,
      emoji: ({ emoji }) => <Text className="text-[21px]">{emoji}</Text>,
      file: ({ mimeType }) => <Icon icon={fileIcon(mimeType)} />,
      member: ({ memberId }) => <AvatarWrapper memberId={memberId} className="size-7" />,
    }),
  );

const ActionTile = ({ icon }: { icon: LucideIcon }) => (
  <View
    className="size-7 items-center justify-center rounded-[7px] border border-border bg-muted/50"
    style={{ borderCurve: "continuous" }}
  >
    <Icon icon={icon} size={15} tone="secondary" />
  </View>
);

export interface RecentListOptions {
  open: OpenHandlers;
  agents: boolean;
}

export const useRecentItems = ({ open, agents }: RecentListOptions) => {
  const agentNoun = useAgentNoun();
  const { recents } = useRecentSearches();
  const targets = Array.take(
    Array.filterMap(recents, ({ key, search }) =>
      Option.fromNullable(recentTargetOf({ search, open, agentTitle: agentNoun.title })).pipe(
        Option.map((target) => ({ key, target })),
      ),
    ),
    RECENT_LIMIT,
  );

  return recentItems({ targets, agents });
};

export const RecentsTop = () => <View testID="searchRecents" className="h-3" />;

export interface RecentRowProps {
  target: RecentTarget;
  onPreloadCircle: (teamId: string) => void;
  onPreloadPerson: (memberId: string) => void;
  onPreloadConversation: (target: SearchConversationTarget) => void;
  onPreloadAgent: (conversationId: string) => void;
}

export const RecentRow = ({
  target,
  onPreloadCircle,
  onPreloadPerson,
  onPreloadConversation,
  onPreloadAgent,
}: RecentRowProps) => {
  const { circleId, personId, conversation, agentId } = target;

  const preload = () => {
    if (circleId !== undefined) onPreloadCircle(circleId);
    if (personId !== undefined) onPreloadPerson(personId);
    if (conversation !== undefined) onPreloadConversation(conversation);
    if (agentId !== undefined) onPreloadAgent(agentId);
  };

  return (
    <SearchRow
      strong
      title={highlightTokens({ text: target.title })}
      subtitle={target.subtitle}
      leading={<RecentLeading visual={target.visual} />}
      onPress={target.open}
      onPressIn={preload}
    />
  );
};

export const SearchActionRow = ({ action }: { action: SearchAction }) => {
  const router = useRouter();
  const agentNoun = useAgentNoun();

  return Match.value(action).pipe(
    Match.when("home", () => (
      <SearchRow
        testID="searchActionHome"
        strong
        title={highlightTokens({ text: m.sidebar_nav_home() })}
        leading={<ActionTile icon={House} />}
        onPress={() => router.navigate("/(app)/(tabs)/(home)")}
      />
    )),
    Match.when("drafts", () => (
      <SearchRow
        testID="searchActionDrafts"
        strong
        title={highlightTokens({ text: m.common_labels_drafts() })}
        leading={<ActionTile icon={FileText} />}
        onPress={() => router.push("/drafts")}
      />
    )),
    Match.when("newConversation", () => (
      <SearchRow
        testID="searchActionNewConversation"
        strong
        title={highlightTokens({ text: m.common_labels_new_conversation() })}
        leading={<ActionTile icon={Plus} />}
        onPress={() => router.push("/composer")}
      />
    )),
    Match.when("newAgentChat", () => (
      <SearchRow
        testID="searchActionNewAgentChat"
        strong
        title={highlightTokens({ text: m.palette_new_agent_chat({ noun: agentNoun.lower }) })}
        leading={<Blobatar id={NEW_AGENT_CHAT_BLOBATAR_ID} size={28} />}
        onPress={() => router.push("/agent")}
      />
    )),
    Match.exhaustive,
  );
};
