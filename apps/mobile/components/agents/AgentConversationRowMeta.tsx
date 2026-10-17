/** @jsxImportSource react */
import type { PressableStateCallbackType } from "react-native";
import type { AgentOutcome } from "@/components/agents/list/agentOutcome";
import type { ThemeScheme } from "@/lib/theme";
import { m } from "@reintersect/copy/messages";
import { captureException } from "@sentry/react-native";
import { ArrowUpRight } from "lucide-react-native";
import { Linking, Pressable, StyleSheet, Text, View } from "react-native";
import { outcomeLine } from "@/components/agents/list/outcomeLine";
import { byScheme, ROW_FONT } from "@/components/chat/rows/rowStyles";
import { guardMenuPress } from "@/components/menus/menuPressGuard";
import { Icon } from "@/components/native/Icon";
import { showToast } from "@/lib/toast";

const RADIUS_MD = 8;

const styles = StyleSheet.create({
  line: { alignItems: "flex-start", columnGap: 4, flexDirection: "row", minWidth: 0, rowGap: 4 },
  link: {
    alignItems: "center",
    borderRadius: RADIUS_MD,
    height: 32,
    justifyContent: "center",
    marginVertical: -6,
    width: 32,
  },
});

const SCHEMED = byScheme((theme) =>
  StyleSheet.create({
    linkPressed: { ...styles.link, backgroundColor: theme.muted },
    outcome: {
      ...ROW_FONT,
      color: theme.mutedForeground,
      flexShrink: 1,
      fontSize: 13,
      lineHeight: 20,
    },
  }),
);

const openPullRequest = (url: string) =>
  void Linking.openURL(url).catch((error: unknown) => {
    captureException(error);
    showToast({ kind: "error", title: m.common_feedback_please_try_again() });
  });

interface PullRequestLinkProps {
  url: string;
  scheme: ThemeScheme;
}

const PullRequestLink = ({ url, scheme }: PullRequestLinkProps) => {
  const linkStyle = ({ pressed }: PressableStateCallbackType) =>
    pressed ? SCHEMED[scheme].linkPressed : styles.link;

  return (
    <Pressable
      accessibilityRole="link"
      accessibilityLabel={m.agents_all_outcome_open_pr()}
      onPress={guardMenuPress(() => openPullRequest(url))}
      style={linkStyle}
    >
      <Icon icon={ArrowUpRight} size={14} tone="secondary" />
    </Pressable>
  );
};

export interface AgentConversationRowMetaProps {
  outcome: AgentOutcome;
  scheme: ThemeScheme;
}

export const AgentConversationRowMeta = ({ outcome, scheme }: AgentConversationRowMetaProps) => (
  <View style={styles.line}>
    <Text numberOfLines={2} lineBreakStrategyIOS="push-out" style={SCHEMED[scheme].outcome}>
      {outcomeLine(outcome)}
    </Text>
    {outcome.kind === "pullRequest" && outcome.url ? (
      <PullRequestLink url={outcome.url} scheme={scheme} />
    ) : null}
  </View>
);
