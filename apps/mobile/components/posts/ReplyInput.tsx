import type { TypingScope } from "@reintersect/effect/schema";
import type { JSONContent } from "@tiptap/core";
import type { ThreadTarget } from "@/components/posts/postContext";
import { createId } from "@paralleldrive/cuid2";
import { m } from "@reintersect/copy/messages";
import { createUlid } from "@reintersect/database/ulid";
import { useZero } from "@reintersect/database/zero/react";
import { formatVideoTimestamp } from "@reintersect/effect/schema";
import { mutators } from "@reintersect/zero";
import { Quote, SquarePlay } from "lucide-react-native";
import { useState } from "react";
import { View } from "react-native";
import { InternalReplyToggle } from "@/components/connect/InternalReplyToggle";
import { htmlMentionsAgent } from "@/components/connect/mentionsAgent";
import { useReplyComposerChoices } from "@/components/connect/useReplyComposerChoices";
import { Icon } from "@/components/native/Icon";
import { Presence } from "@/components/native/Presence";
import { ComposerChip } from "@/components/posts/ComposerChip";
import { useOptionalPostContext } from "@/components/posts/postContext";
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

const UNLOADED_ROOT = {};

const replyTypingScope = (
  postId: string | undefined,
  threadTarget: ThreadTarget | null,
): TypingScope | null => {
  if (postId === undefined) return null;

  return threadTarget === null
    ? { kind: "post", postId }
    : { kind: "reply", commentId: threadTarget.commentId, postId };
};

export interface ReplyInputProps {
  onSent?: (replyId: string, targetId: string | null) => void;
  onThreadTargetPress?: () => void;
}

export const ReplyInput = ({ onSent, onThreadTargetPress }: ReplyInputProps) => {
  const z = useZero();
  const postContext = useOptionalPostContext();
  const post = postContext?.post;
  const threadTarget = postContext?.threadTarget ?? null;
  const quoteDraft = postContext?.quoteDraft ?? null;
  const { moment, clearMoment, restoreMoment } = useVideoMomentParams();
  const hasContext = threadTarget !== null || moment !== null || quoteDraft !== null;
  const merged = post !== undefined && post.mergedIntoPostId !== null;
  const [mentionsAgent, setMentionsAgent] = useState(false);
  const choices = useReplyComposerChoices({
    external: post?.team?.external === true,
    mentionsAgent,
    root: post ?? UNLOADED_ROOT,
    targetId: threadTarget?.commentId ?? null,
  });
  const typing = useTypingBroadcast(replyTypingScope(post?.id, threadTarget));

  const sendReply = (content: JSONContent, restoreDraft: () => boolean) => {
    if (post === undefined) return;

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
    postContext?.setQuoteDraft(null);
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
      postContext?.setThreadTarget(sent.threadTarget);
      postContext?.setQuoteDraft(sent.quoteDraft);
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
      <Presence value={hasContext ? { threadTarget, moment, quoteDraft } : null} variant="glass">
        {(context) => (
          <View className="mb-2.5 min-w-0 flex-row flex-wrap gap-1.5">
            {context.threadTarget ? (
              <ComposerChip
                testID="threadReplyContextBar"
                removeTestID="clearThreadTargetButton"
                {...threadChipCopy(context.threadTarget.authorFirstName)}
                removeLabel={m.circles_reply_target_clear()}
                onPress={onThreadTargetPress}
                onRemove={() => postContext?.setThreadTarget(null)}
              />
            ) : null}
            {context.moment ? (
              <ComposerChip
                testID="videoMomentReplyContextBar"
                removeTestID="clearVideoMomentButton"
                label={m.video_transcript_row_reply_at({
                  time: formatVideoTimestamp(context.moment.timeMs),
                })}
                removeLabel={m.common_actions_remove()}
                leading={<Icon icon={SquarePlay} size={14} tone="secondary" />}
                onRemove={clearMoment}
              />
            ) : null}
            {context.quoteDraft ? (
              <ComposerChip
                testID="quoteReplyContextBar"
                removeTestID="clearQuoteButton"
                label={m.mobile_reply_quoting({ text: context.quoteDraft.excerpt })}
                removeLabel={m.editor_quote_remove()}
                leading={<Icon icon={Quote} size={14} tone="secondary" />}
                onRemove={() => postContext?.setQuoteDraft(null)}
              />
            ) : null}
          </View>
        )}
      </Presence>
      <ReplyCapsule
        placeholder={
          threadTarget ? m.mobile_posts_replyinput_reply_in_thread() : m.circles_reply_placeholder()
        }
        focusRequest={quoteDraft?.key ?? momentKey}
        prefixContent={prefixContent}
        accessory={choices.canMarkInternal ? <InternalReplyToggle choices={choices} /> : undefined}
        keepAccessory={choices.internalOn}
        sendBlocked={post === undefined || choices.pending || merged}
        onSend={sendReply}
        onTyping={typing.pulse}
        onHtmlChange={(html) => setMentionsAgent(htmlMentionsAgent(html))}
      />
    </View>
  );
};
