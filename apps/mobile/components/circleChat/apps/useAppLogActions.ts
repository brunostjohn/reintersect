import type { AppLogEvent } from "./types";
import { createId } from "@paralleldrive/cuid2";
import { m } from "@reintersect/copy/messages";
import { createUlid } from "@reintersect/database/ulid";
import { useZero } from "@reintersect/database/zero/react";
import { getConversationPermalink } from "@reintersect/effect/schema";
import { mutators } from "@reintersect/zero";
import { captureException } from "@sentry/react-native";
import * as Clipboard from "expo-clipboard";
import { useRouter } from "expo-router";
import { useState } from "react";
import { circleViewSwitchParams } from "@/components/circleChat/circleChatViews";
import { useOpenCircleConversation } from "@/components/circleChat/useOpenCircleConversation";
import { captureMobileEvent } from "@/lib/analytics";
import { DASHBOARD_URL } from "@/lib/constants";
import { haptics } from "@/lib/haptics";
import { observeMutation } from "@/lib/optimisticMutation";
import { showToast } from "@/lib/toast";

interface AppLogActionsOptions {
  readonly teamId: string;
  readonly teamSlug: string;
}

type ReactionSource = "reaction_chip" | "reaction_picker";

export const useAppLogActions = ({ teamId, teamSlug }: AppLogActionsOptions) => {
  const zero = useZero();
  const router = useRouter();
  const openConversation = useOpenCircleConversation(teamId);
  const [moving, setMoving] = useState<ReadonlySet<string>>(new Set());

  const move = (postId: string) => {
    if (moving.has(postId)) return;

    const createdAt = Date.now();

    setMoving((current) => new Set([...current, postId]));
    const outcome = observeMutation(() =>
      zero.mutate(
        mutators.post.promote({
          postId,
          eventId: createUlid(createdAt),
          createdAt,
          subscriberId: createId(),
        }),
      ),
    );

    void outcome.applied.then(() =>
      setMoving((current) => new Set([...current].filter((id) => id !== postId))),
    );
    void outcome.confirmed.then((confirmed) => {
      if (!confirmed) showToast({ kind: "error", title: m.circles_apps_log_move_failed() });
    });
  };

  const copyLink = (postId: string) =>
    void Clipboard.setStringAsync(
      getConversationPermalink({ origin: DASHBOARD_URL, teamSlug, postId }),
    ).then(
      () => haptics.success(),
      (error: unknown) => {
        captureException(error);
        showToast({ kind: "error", title: m.common_feedback_couldnt_copy_link() });
      },
    );

  const react = (event: AppLogEvent, emoji: string, source: ReactionSource) => {
    const { target } = event;
    const created = { emoji, id: createId(), createdAt: Date.now() };

    if (target.kind === "post") {
      captureMobileEvent("post_reaction_selected", {
        action: "add",
        post_id: target.postId,
        target_circle_id: teamId,
        emoji,
        source,
      });
      observeMutation(() =>
        zero.mutate(mutators.postReaction.create({ ...created, postId: target.postId })),
      );
      return;
    }

    captureMobileEvent("comment_reaction_selected", {
      action: "add",
      comment_id: target.commentId,
      post_id: target.postId,
      target_circle_id: teamId,
      emoji,
      source,
    });
    observeMutation(() =>
      zero.mutate(mutators.commentReaction.create({ ...created, commentId: target.commentId })),
    );
  };

  const unreact = (event: AppLogEvent, emoji: string) => {
    const { target } = event;

    if (target.kind === "post") {
      captureMobileEvent("post_reaction_selected", {
        action: "remove",
        post_id: target.postId,
        target_circle_id: teamId,
        emoji,
        source: "reaction_chip",
      });
      observeMutation(() =>
        zero.mutate(mutators.postReaction.delete({ emoji, postId: target.postId })),
      );
      return;
    }

    captureMobileEvent("comment_reaction_selected", {
      action: "remove",
      comment_id: target.commentId,
      post_id: target.postId,
      target_circle_id: teamId,
      emoji,
      source: "reaction_chip",
    });
    observeMutation(() =>
      zero.mutate(mutators.commentReaction.delete({ emoji, commentId: target.commentId })),
    );
  };

  return {
    move,
    moving,
    open: (postId: string) => openConversation(postId, "app_log"),
    showInChat: (anchorEntryId: string) =>
      router.setParams({ ...circleViewSwitchParams("chat"), message: anchorEntryId }),
    copyLink,
    react,
    unreact,
  };
};

export type AppLogActions = ReturnType<typeof useAppLogActions>;
