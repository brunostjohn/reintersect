import type { JSONContent } from "@tiptap/core";
import type { ReactNode } from "react";
import { createId } from "@paralleldrive/cuid2";
import { m } from "@reintersect/copy/messages";
import { createUlid } from "@reintersect/database/ulid";
import { useZero } from "@reintersect/database/zero/react";
import { formatVideoTimestamp } from "@reintersect/effect/schema";
import { mutators } from "@reintersect/zero";
import { Quote, SquarePlay } from "lucide-react-native";
import { useLayoutEffect, useState } from "react";
import { View } from "react-native";
import { InternalReplyToggle } from "@/components/connect/InternalReplyToggle";
import { htmlMentionsAgent } from "@/components/connect/mentionsAgent";
import { useReplyComposerChoices } from "@/components/connect/useReplyComposerChoices";
import { Icon } from "@/components/native/Icon";
import { ComposerChip } from "@/components/posts/ComposerChip";
import { usePost } from "@/components/posts/postContext";
import { ReplyCapsule } from "@/components/posts/ReplyCapsule";
import { useVideoMomentParams } from "@/components/posts/useVideoMomentParams";
import { withVideoMoment } from "@/components/video/videoMomentReply";
import { useTypingBroadcast } from "@/hooks/useRealtimeActivity";
import { haptics } from "@/lib/haptics";
import { observeMutation } from "@/lib/optimisticMutation";
import { showToast } from "@/lib/toast";

const threadChipCopy = (name: string) =>
  name
    ? {
        accessibilityLabel: m.circles_reply_target_named_thread({ name }),
        label: m.circles_reply_target_name_thread({ name }),
      }
    : {
        accessibilityLabel: m.circles_reply_target_thread(),
        label: m.circles_reply_target_thread(),
      };

const withQuote = (content: JSONContent, quote: JSONContent): JSONContent => ({
  ...content,
  content: [quote, ...(content.content ?? [])],
});

export interface ReplyInputProps {
  contextTrailing?: ReactNode;
  onContextChange?: (hasContext: boolean) => void;
  onSent?: (replyId: string, targetId: string | null) => void;
  onThreadTargetPress?: () => void;
}

export const ReplyInput = ({
  contextTrailing,
  onContextChange,
  onSent,
  onThreadTargetPress,
}: ReplyInputProps) => {
  const z = useZero();
  const { post, threadTarget, setThreadTarget, quoteDraft, setQuoteDraft } = usePost();
  const { moment, clearMoment, restoreMoment } = useVideoMomentParams();
  const hasContext = threadTarget !== null || moment !== null || quoteDraft !== null;
  const [mentionsAgent, setMentionsAgent] = useState(false);
  const choices = useReplyComposerChoices({
    external: post.team?.external === true,
    mentionsAgent,
    root: post,
    targetId: threadTarget?.commentId ?? null,
  });

  useLayoutEffect(() => {
    onContextChange?.(hasContext);
  }, [hasContext, onContextChange]);
  const typing = useTypingBroadcast(
    threadTarget === null
      ? { kind: "post", postId: post.id }
      : { kind: "reply", commentId: threadTarget.commentId, postId: post.id },
  );

  const sendReply = (content: JSONContent, restoreDraft: () => boolean) => {
    const sent = {
      internal: choices.internalBehindMention ?? choices.sendsInternal,
      moment,
      quoteDraft,
      threadTarget,
    };
    const id = createId();
    const createdAt = Date.now();
    const outcome = observeMutation(() =>
      z.mutate(
        mutators.comment.create({
          content,
          postId: post.id,
          id,
          createdAt,
          eventId: createUlid(createdAt),
          postSubscriberId: createId(),
          threadSubscriberId: createId(),
          internal: choices.sendsInternal,
          internalDefault: choices.internalDefault,
          ...(threadTarget === null ? {} : { repliesToId: threadTarget.commentId }),
        }),
      ),
    );

    haptics.press();
    typing.stop();
    setQuoteDraft(null);
    clearMoment();
    setMentionsAgent(false);
    choices.resetInternal();

    void outcome.applied.then((applied) => {
      if (applied) onSent?.(id, sent.threadTarget?.commentId ?? null);
    });

    void outcome.confirmed.then((confirmed) => {
      if (confirmed) return;
      showToast({
        detail: m.common_feedback_please_try_again(),
        kind: "error",
        title: m.mobile_reply_send_failed(),
      });
      if (!restoreDraft()) return;
      setThreadTarget(sent.threadTarget);
      setQuoteDraft(sent.quoteDraft);
      restoreMoment(sent.moment);
      choices.setInternal(sent.internal);
    });
  };

  const prefixContent =
    moment || quoteDraft
      ? (content: JSONContent) => {
          const withMoment = moment ? withVideoMoment(content, moment) : content;
          return quoteDraft ? withQuote(withMoment, quoteDraft.node) : withMoment;
        }
      : undefined;
  const momentKey = moment ? `${moment.assetId}:${moment.timeMs}` : undefined;

  return (
    <View>
      {hasContext ? (
        <View className="mb-2.5 flex-row items-center gap-2">
          <View className="min-w-0 flex-1 flex-row flex-wrap gap-1.5">
            {threadTarget ? (
              <ComposerChip
                testID="threadReplyContextBar"
                removeTestID="clearThreadTargetButton"
                {...threadChipCopy(threadTarget.authorFirstName)}
                removeLabel={m.circles_reply_target_clear()}
                onPress={onThreadTargetPress}
                onRemove={() => setThreadTarget(null)}
              />
            ) : null}
            {moment ? (
              <ComposerChip
                testID="videoMomentReplyContextBar"
                removeTestID="clearVideoMomentButton"
                label={m.video_transcript_row_reply_at({
                  time: formatVideoTimestamp(moment.timeMs),
                })}
                removeLabel={m.common_actions_remove()}
                leading={<Icon icon={SquarePlay} size={14} tone="secondary" />}
                onRemove={clearMoment}
              />
            ) : null}
            {quoteDraft ? (
              <ComposerChip
                testID="quoteReplyContextBar"
                removeTestID="clearQuoteButton"
                label={m.mobile_reply_quoting({ text: quoteDraft.excerpt })}
                removeLabel={m.editor_quote_remove()}
                leading={<Icon icon={Quote} size={14} tone="secondary" />}
                onRemove={() => setQuoteDraft(null)}
              />
            ) : null}
          </View>
          {contextTrailing}
        </View>
      ) : null}
      <ReplyCapsule
        placeholder={
          threadTarget ? m.mobile_posts_replyinput_reply_in_thread() : m.circles_reply_placeholder()
        }
        focusRequest={quoteDraft?.key ?? momentKey}
        prefixContent={prefixContent}
        accessory={<InternalReplyToggle choices={choices} />}
        keepAccessory={choices.internalOn}
        sendBlocked={choices.pending}
        onSend={sendReply}
        onTyping={typing.pulse}
        onHtmlChange={(html) => setMentionsAgent(htmlMentionsAgent(html))}
      />
    </View>
  );
};
