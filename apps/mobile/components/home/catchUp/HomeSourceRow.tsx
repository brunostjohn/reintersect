import type { HomeSourceView } from "./types";
import { m } from "@reintersect/copy/messages";
import { cn, Text } from "@reintersect/ui-react-native";
import { Bot } from "lucide-react-native";
import { Pressable, View } from "react-native";
import { AgentKindIcon } from "@/components/agents/AgentKindChip";
import { ChatActorAvatar } from "@/components/chat/rows/ChatActorAvatar";
import { useHomeIntent } from "@/components/home/HomeListProvider";
import { Icon } from "@/components/native/Icon";
import { clockTime } from "@/lib/calendarTime";
import { homeHrefPrefetchJob } from "./homeLinePrefetch";
import { useOpenHomeHref } from "./homeNavigation";

const FACE_SIZE = 16;
const AGENT_GLYPH_SIZE = 14;

const SourceFace = ({ source }: { source: HomeSourceView }) => {
  const { face, failed } = source;
  const tone = failed ? "destructive" : "label";

  if (face.kind === "actor") return <ChatActorAvatar identity={face.identity} size={FACE_SIZE} />;
  if (face.agentKind !== null && face.agentKind !== "reintersect") {
    return <AgentKindIcon kind={face.agentKind} size={AGENT_GLYPH_SIZE} tone={tone} />;
  }

  return <Icon icon={Bot} size={AGENT_GLYPH_SIZE} tone={tone} />;
};

const SourceText = ({ source }: { source: HomeSourceView }) => {
  if (source.failed && source.text === "") {
    return (
      <Text className="text-[13px] text-foreground/75 leading-5">
        {m.home_brief_source_failed({ agent: source.name })}
      </Text>
    );
  }

  return (
    <Text className="text-[13px] leading-5">
      <Text className="font-medium text-foreground">{source.name} </Text>
      <Text
        accessibilityLabel={
          source.machine ? `${m.circle_chat_machine_written()}: ${source.text}` : undefined
        }
        className={source.machine ? "text-muted-foreground" : "text-foreground/75"}
      >
        {source.text}
      </Text>
    </Text>
  );
};

export interface HomeSourceRowProps {
  source: HomeSourceView;
}

export const HomeSourceRow = ({ source }: HomeSourceRowProps) => {
  const openHref = useOpenHomeHref();
  const preload = useHomeIntent();
  const { href } = source;

  return (
    <Pressable
      testID="homeSourceRow"
      accessibilityRole={href === null ? undefined : "link"}
      disabled={href === null}
      onPress={() => {
        if (href !== null) openHref(href);
      }}
      onPressIn={() => {
        if (href !== null) preload((job) => homeHrefPrefetchJob(href, job));
      }}
      className={cn(
        "-mx-1.5 flex-row items-start gap-2.5 rounded-md px-1.5 py-1.5",
        href !== null && "active:bg-muted/60",
      )}
    >
      <View className="h-5 w-4 items-center justify-center">
        <SourceFace source={source} />
      </View>
      <View className="min-w-0 flex-1">
        <SourceText source={source} />
      </View>
      <Text className="text-muted-foreground text-xs tabular-nums leading-5">
        {clockTime(source.at)}
      </Text>
    </Pressable>
  );
};
