import type { RunCard } from "@/components/chat/model/types";
import { ContentCard } from "@reintersect/tiptap/react-native";
import { useRouter } from "expo-router";
import { View } from "react-native";
import { Blobatar } from "@/components/Blobatar";
import { useAgentNoun } from "@/hooks/useAgentNoun";
import { chatRunRoute, runStateLabel } from "./runCard";

const RUN_FACE_SIZE = 28;

export interface ChatRunCardProps {
  run: RunCard;
}

export const ChatRunCard = ({ run }: ChatRunCardProps) => {
  const router = useRouter();
  const noun = useAgentNoun();

  return (
    <View className="min-w-0 max-w-xl" testID="chatRunCard">
      <ContentCard
        title={run.title.trim() || noun.title}
        subtitle={runStateLabel(run.state)}
        subtitleClassName={run.state === "failed" ? "text-destructive" : undefined}
        leading={<Blobatar id={run.runId} size={RUN_FACE_SIZE} />}
        accessibilityRole="link"
        onPress={() => router.push(chatRunRoute(run))}
      />
    </View>
  );
};
