import type { ReactNode } from "react";
import type { ProactiveCitation as Citation } from "./machineRows";
import type { MachineActions } from "./types";
import { m } from "@reintersect/copy/messages";
import { useQuery } from "@reintersect/database/zero/react";
import { Text } from "@reintersect/ui-react-native";
import { queries } from "@reintersect/zero";
import { Gavel, MessageSquare, MessagesSquare } from "lucide-react-native";
import { Pressable, View } from "react-native";
import { useOpenAgentLink } from "@/components/agents/AgentLink";
import { citedMessage } from "@/components/chat/model/rowLabels";
import { ChatActorAvatar } from "@/components/chat/rows/ChatActorAvatar";
import { phaseToneColor } from "@/components/chat/rows/statusVisuals";
import { Icon } from "@/components/native/Icon";
import { useResolvedScheme, useTheme } from "@/hooks/useTheme";
import { useMyMemberId } from "@/lib/member";
import { citationByline, relatedElsewhere } from "./machineRows";

const GLYPH_SIZE = 14;
const FACE_SIZE = 16;
const CITED_TTL = "1m";

interface CitationSourceProps {
  glyph: ReactNode;
  label: string;
  detail: string;
  onPress?: () => void;
  testID: string;
}

const CitationSource = ({ glyph, label, detail, onPress, testID }: CitationSourceProps) => (
  <Pressable
    accessibilityRole={onPress === undefined ? undefined : "link"}
    disabled={onPress === undefined}
    onPress={onPress}
    className="-mx-1.5 max-w-full flex-row items-start gap-2 rounded-md px-1.5 py-0.5 active:bg-muted/50"
    testID={testID}
  >
    <View className="h-5 w-4 items-center justify-center">{glyph}</View>
    <Text numberOfLines={2} className="min-w-0 shrink font-sans text-xs leading-5">
      <Text className="font-medium font-sans text-foreground/80 text-xs leading-5">{label}</Text>
      {detail === "" ? null : (
        <Text className="font-sans text-muted-foreground text-xs leading-5">{` ${detail}`}</Text>
      )}
    </Text>
  </Pressable>
);

interface MessageCitationProps {
  messageId: string;
  actions: MachineActions;
}

const MessageCitation = ({ messageId, actions }: MessageCitationProps) => {
  const viewerId = useMyMemberId();
  const [entry] = useQuery(
    queries.circleChat.streamEntry({ teamId: actions.teamId, key: messageId }),
    {
      ttl: CITED_TTL,
    },
  );
  const cited = entry?.message === undefined ? null : citedMessage(entry.message, viewerId);
  const jump = () => actions.jumpToMessage(messageId);

  if (cited === null) {
    return (
      <CitationSource
        glyph={<Icon icon={MessageSquare} size={GLYPH_SIZE} />}
        label={m.circle_chat_machine_proactive_message()}
        detail=""
        onPress={jump}
        testID="proactiveCitation-message"
      />
    );
  }

  return (
    <CitationSource
      glyph={<ChatActorAvatar identity={cited.author.identity} size={FACE_SIZE} />}
      label={citationByline({ name: cited.author.shortName, at: cited.at, now: Date.now() })}
      detail={`“${cited.snippet.trim()}”`}
      onPress={jump}
      testID="proactiveCitation-message"
    />
  );
};

export interface ProactiveCitationProps {
  citation: Citation;
  actions: MachineActions;
}

export const ProactiveCitation = ({ citation, actions }: ProactiveCitationProps) => {
  const scheme = useResolvedScheme();
  const theme = useTheme();
  const openLink = useOpenAgentLink();

  if (citation.kind === "message") {
    return <MessageCitation messageId={citation.messageId} actions={actions} />;
  }

  if (citation.kind === "decision") {
    const { title, href } = citation.decision;
    const gavelColor = phaseToneColor({
      phase: "decided",
      scheme,
      mutedForeground: theme.mutedForeground,
    });

    return (
      <CitationSource
        glyph={<Icon icon={Gavel} size={GLYPH_SIZE} color={gavelColor} />}
        label={m.common_labels_decision()}
        detail={title}
        onPress={href === null ? undefined : () => openLink(href)}
        testID="proactiveCitation-decision"
      />
    );
  }

  const related = citation.conversation;
  const elsewhere = relatedElsewhere(related, actions.teamSlug);
  const { href } = related;
  const label =
    elsewhere && related.circleName !== null
      ? m.circle_chat_machine_proactive_conversation_in({ circle: related.circleName })
      : m.circle_chat_machine_proactive_conversation();

  return (
    <CitationSource
      glyph={<Icon icon={MessagesSquare} size={GLYPH_SIZE} />}
      label={label}
      detail={related.title}
      onPress={
        elsewhere && href !== null
          ? () => openLink(href)
          : () => actions.openConversation(related.postId, "proactive")
      }
      testID="proactiveCitation-conversation"
    />
  );
};
