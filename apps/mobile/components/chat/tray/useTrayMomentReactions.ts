import type { AvatarUser } from "@/components/AvatarWrapper";
import type { VideoMarker } from "./videoMarkers";
import { createId } from "@paralleldrive/cuid2";
import { m } from "@reintersect/copy/messages";
import { useQuery, useZero } from "@reintersect/database/zero/react";
import { userDisplayName } from "@reintersect/effect/clientUtils";
import { videoMomentBucketMs } from "@reintersect/effect/schema/videoMoments";
import { mutators, queries } from "@reintersect/zero";
import { Array, Option } from "effect";
import { useState } from "react";
import { captureMobileEvent } from "@/lib/analytics";
import { useMyMemberId } from "@/lib/member";
import { observeMutation } from "@/lib/optimisticMutation";
import { showToast } from "@/lib/toast";

export type MomentReactionSource = "overlay_quick" | "overlay_picker" | "marker_panel";

export interface MomentReaction extends VideoMarker {
  readonly memberId: string;
  readonly actorName: string | undefined;
  readonly user: AvatarUser | null;
}

interface MomentReactionInput {
  readonly emoji: string;
  readonly timeMs: number;
  readonly source: MomentReactionSource;
}

export const useTrayMomentReactions = (fileUploadId: string) => {
  const zero = useZero();
  const myMemberId = useMyMemberId();
  const [pending, setPending] = useState(false);
  const [reactions] = useQuery(queries.videoMomentReactions.byFileUploadId({ fileUploadId }));
  const markers = Array.map(
    reactions,
    (reaction): MomentReaction => ({
      id: reaction.id,
      emoji: reaction.emoji,
      timeMs: reaction.timeMs,
      own: reaction.memberId === myMemberId,
      memberId: reaction.memberId,
      actorName: userDisplayName(reaction.member?.user, "") || undefined,
      user: reaction.member?.user ?? null,
    }),
  );

  const ownAt = (timeMs: number) => {
    const bucket = videoMomentBucketMs(timeMs);

    return Array.filter(markers, (marker) => marker.own && marker.timeMs === bucket);
  };

  const mutationFor = (mine: MomentReaction | null, emoji: string, bucket: number) =>
    mine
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

  const commit = (mine: MomentReaction | null, { emoji, timeMs, source }: MomentReactionInput) => {
    setPending(true);
    const outcome = observeMutation(() => mutationFor(mine, emoji, videoMomentBucketMs(timeMs)));
    void outcome.applied.then(() => setPending(false));
    void outcome.confirmed.then((confirmed) => {
      if (confirmed) {
        captureMobileEvent("video_moment_reaction_selected", {
          file_upload_id: fileUploadId,
          emoji,
          action: mine ? "remove" : "add",
          source,
        });
        return;
      }
      showToast({
        title: mine ? m.video_reaction_remove_failed() : m.video_reaction_add_failed(),
        kind: "error",
      });
    });
  };

  const toggle = (input: MomentReactionInput) => {
    if (pending) return null;

    const mine = Option.getOrNull(
      Array.findFirst(ownAt(input.timeMs), (marker) => marker.emoji === input.emoji),
    );

    commit(mine, input);

    return mine ? "remove" : "add";
  };

  return {
    markers,
    pending,
    activeEmojis: (timeMs: number) => new Set(Array.map(ownAt(timeMs), ({ emoji }) => emoji)),
    toggle,
  };
};
