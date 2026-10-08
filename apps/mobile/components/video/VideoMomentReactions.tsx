import { createId } from "@paralleldrive/cuid2";
import { m } from "@reintersect/copy/messages";
import { useQuery, useZero } from "@reintersect/database/zero/react";
import { videoMomentBucketMs } from "@reintersect/effect/schema";
import { Text } from "@reintersect/ui-react-native";
import { mutators, queries } from "@reintersect/zero";
import { useState } from "react";
import { View } from "react-native";
import { useEmojiPicker } from "@/components/emoji/EmojiPickerProvider";
import { ReactionList } from "@/components/reactions/ReactionList";
import { memberReactionActor } from "@/components/reactions/reactionActors";
import { captureMobileEvent } from "@/lib/analytics";
import { useMyMemberId } from "@/lib/member";
import { showToast } from "@/lib/toast";

interface VideoMomentReactionsProps {
  fileUploadId: string;
  timeMs: number;
}

export const VideoMomentReactions = ({ fileUploadId, timeMs }: VideoMomentReactionsProps) => {
  const zero = useZero();
  const myMemberId = useMyMemberId();
  const { pickEmoji } = useEmojiPicker();
  const [pending, setPending] = useState(false);
  const [reactions] = useQuery(queries.videoMomentReactions.byFileUploadId({ fileUploadId }));
  const bucket = videoMomentBucketMs(timeMs);
  const current = reactions.filter((reaction) => reaction.timeMs === bucket);
  const minute = Math.floor(bucket / 60_000);
  const second = String(Math.floor(bucket / 1000) % 60).padStart(2, "0");

  const change = async (
    emoji: string,
    isReacted: boolean,
    source: "overlay_picker" | "marker_panel",
  ) => {
    if (pending) return;
    setPending(true);
    try {
      const mine = current.find(
        (reaction) => reaction.emoji === emoji && reaction.memberId === myMemberId,
      );
      const result =
        isReacted && mine
          ? zero.mutate(mutators.videoMomentReaction.delete({ id: mine.id }))
          : zero.mutate(
              mutators.videoMomentReaction.create({
                id: createId(),
                fileUploadId,
                emoji,
                timeMs: bucket,
                createdAt: Date.now(),
              }),
            );
      const client = await result.client;
      if (client.type === "error") throw new Error(client.error.message);
      const server = await result.server;
      if (server.type === "error") throw new Error(server.error.message);
      captureMobileEvent("video_moment_reaction_selected", {
        file_upload_id: fileUploadId,
        emoji,
        action: isReacted && mine ? "remove" : "add",
        source,
      });
    } catch {
      showToast({
        title: isReacted ? m.video_reaction_remove_failed() : m.video_reaction_add_failed(),
        kind: "error",
      });
    } finally {
      setPending(false);
    }
  };

  return (
    <View className="gap-1.5 px-4 pt-5">
      <Text className="text-footnote text-muted-foreground tabular-nums">
        {m.mobile_video_reactions_at({ time: `${minute}:${second}` })}
      </Text>
      <ReactionList
        reactions={current}
        actorOf={(reaction) => ({ ...memberReactionActor(reaction), emoji: reaction.emoji })}
        myMemberId={myMemberId}
        onToggle={(emoji, isReacted) => {
          void change(emoji, isReacted, "marker_panel");
        }}
        onAdd={
          pending
            ? undefined
            : () =>
                pickEmoji((emoji) => {
                  void change(emoji, false, "overlay_picker");
                })
        }
      />
    </View>
  );
};
