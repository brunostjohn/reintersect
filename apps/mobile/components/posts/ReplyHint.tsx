import type { PostReplyHintCitation } from "@reintersect/effect/schema";
import { m } from "@reintersect/copy/messages";
import { useQuery } from "@reintersect/database/zero/react";
import { PostReplyHintCitationsSchema } from "@reintersect/effect/schema";
import { Text } from "@reintersect/ui-react-native";
import { queries } from "@reintersect/zero";
import { Option, Schema } from "effect";
import { ArrowUpRight, Brain, X } from "lucide-react-native";
import { useFeatureFlagResult } from "posthog-react-native";
import { useEffect } from "react";
import { Pressable, View } from "react-native";
import { useOpenAgentLink } from "@/components/agents/AgentLink";
import { guardMenuPress } from "@/components/menus/menuPressGuard";
import { Icon } from "@/components/native/Icon";
import { dismissReplyHint, useReplyHintDismissed } from "@/components/posts/dismissedReplyHints";
import { captureMobileEvent } from "@/lib/analytics";
import { dev } from "@/lib/constants";
import { haptics } from "@/lib/haptics";
import { useActiveMemberIds } from "@/lib/member";
import { posthog } from "@/lib/posthog";

const decodeCitations = Schema.decodeUnknownOption(PostReplyHintCitationsSchema);
const shownHints = new Set<string>();

const citationKey = (citation: PostReplyHintCitation) =>
  citation.kind === "memory" ? `memory:${citation.memoryId}` : `decision:${citation.decisionId}`;

interface CitationRowProps {
  citation: PostReplyHintCitation;
  onOpen: (citation: PostReplyHintCitation, permalink: string) => void;
}

const CitationRow = ({ citation, onOpen }: CitationRowProps) => {
  const title = citation.kind === "memory" ? citation.text : citation.title;
  const meta = citation.kind === "memory" ? citation.sourceLabel : m.common_labels_decision();
  const { permalink } = citation;

  return (
    <Pressable
      testID="replyHintCitation"
      accessibilityRole={permalink ? "link" : undefined}
      disabled={!permalink}
      onPress={permalink ? guardMenuPress(() => onOpen(citation, permalink)) : undefined}
      className="min-h-11 flex-row items-start gap-2.5 rounded-md px-2 py-1.5 active:bg-muted"
    >
      <View className="min-w-0 flex-1">
        <Text
          numberOfLines={citation.kind === "memory" ? 2 : 1}
          className="text-[13px] text-foreground/80 leading-snug"
        >
          {title}
        </Text>
        {meta ? (
          <Text numberOfLines={1} className="mt-0.5 text-[11px] text-foreground/70">
            {meta}
          </Text>
        ) : null}
      </View>
      {permalink ? (
        <View className="mt-0.5">
          <Icon icon={ArrowUpRight} size={14} />
        </View>
      ) : null}
    </Pressable>
  );
};

export interface ReplyHintProps {
  postId: string;
  replyId: string;
}

export const ReplyHint = ({ postId, replyId }: ReplyHintProps) => {
  const flag = useFeatureFlagResult("memoryExtras", posthog);
  const enabled = dev || (flag?.variant ?? flag?.enabled) === true;
  const { userId } = useActiveMemberIds();
  const dismissed = useReplyHintDismissed(userId, replyId);
  const openLink = useOpenAgentLink();
  const [hint] = useQuery(enabled && queries.posts.replyHint({ postId, replyId }));

  const answer = hint?.status === "answered" ? (hint.answer ?? "") : "";
  const citations =
    answer === "" ? undefined : Option.getOrUndefined(decodeCitations(hint?.citations));
  const visible = citations !== undefined && !dismissed;
  const citationCount = citations?.length ?? 0;

  useEffect(() => {
    if (!visible || shownHints.has(replyId)) return;
    shownHints.add(replyId);
    captureMobileEvent("post_hint_shown", {
      post_id: postId,
      reply_id: replyId,
      citation_count: citationCount,
    });
  }, [visible, replyId, postId, citationCount]);

  if (!(visible && citations)) return null;

  const open = (citation: PostReplyHintCitation, permalink: string) => {
    captureMobileEvent("post_hint_clicked", {
      post_id: postId,
      reply_id: replyId,
      kind: citation.kind,
    });
    openLink(permalink);
  };

  const dismiss = () => {
    haptics.select();
    captureMobileEvent("post_hint_dismissed", { post_id: postId, reply_id: replyId });
    dismissReplyHint(userId, replyId);
  };

  return (
    <View testID="replyHint" className="mx-3 overflow-hidden rounded-xl border border-border">
      <View className="bg-muted/70 px-3 pt-2 pb-2.5">
        <View className="flex-row items-center gap-1.5">
          <Icon icon={Brain} size={14} tone="secondary" />
          <Text
            accessibilityRole="header"
            className="flex-1 font-medium text-foreground/70 text-xs"
          >
            {m.common_labels_from_memory()}
          </Text>
          <Pressable
            testID="replyHintDismiss"
            accessibilityRole="button"
            accessibilityLabel={m.circles_reply_hint_dismiss()}
            onPress={guardMenuPress(dismiss)}
            hitSlop={8}
            className="-my-1 -mr-1.5 size-7 items-center justify-center rounded-full active:bg-muted"
          >
            <Icon icon={X} size={14} />
          </Pressable>
        </View>
        <Text className="mt-2 text-foreground text-sm">{answer}</Text>
      </View>
      {citations.length > 0 ? (
        <View className="gap-1.5 p-1">
          {citations.map((citation) => (
            <CitationRow key={citationKey(citation)} citation={citation} onOpen={open} />
          ))}
        </View>
      ) : null}
    </View>
  );
};
