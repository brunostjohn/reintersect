/** @jsxImportSource react */
import type { ActorIdentity } from "@/components/chat/model/actorIdentityTypes";
import { m } from "@reintersect/copy/messages";
import { useContext } from "react";
import { StyleSheet, Text, View } from "react-native";
import { useAgentNoun } from "@/hooks/useAgentNoun";
import { useResolvedScheme } from "@/hooks/useTheme";
import { ChatAgentNounContext } from "./chatAgentNoun";
import { byScheme, ROW_FONT } from "./rowStyles";

const SCHEMED = byScheme((theme) =>
  StyleSheet.create({
    chip: {
      borderColor: theme.border,
      borderRadius: 9999,
      borderWidth: 1,
      flexShrink: 0,
      height: 20,
      justifyContent: "center",
      paddingLeft: 8,
      paddingRight: 8,
    },
    label: {
      ...ROW_FONT,
      color: theme.mutedForeground,
      fontSize: 11,
      fontWeight: "500",
      lineHeight: 13,
    },
  }),
);

interface ActorChipLabelProps {
  label: string;
}

const ActorChipLabel = ({ label }: ActorChipLabelProps) => {
  const styles = SCHEMED[useResolvedScheme()];

  return (
    <View style={styles.chip}>
      <Text numberOfLines={1} lineBreakStrategyIOS="push-out" style={styles.label}>
        {label}
      </Text>
    </View>
  );
};

const OwnAgentChip = () => <ActorChipLabel label={useAgentNoun().title} />;

const AgentChip = () => {
  const listTitle = useContext(ChatAgentNounContext);

  return listTitle === null ? <OwnAgentChip /> : <ActorChipLabel label={listTitle} />;
};

export interface ChatActorChipProps {
  identity: ActorIdentity;
}

export const ChatActorChip = ({ identity }: ChatActorChipProps) => {
  if (identity.kind === "app") return <ActorChipLabel label={m.circles_apps_app_chip()} />;
  if (identity.kind === "agent") return <AgentChip />;

  return null;
};
