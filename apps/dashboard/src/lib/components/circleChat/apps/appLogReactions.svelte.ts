import type { ReactionAction } from "$lib/analytics/types";
import type { MessageReactionSource } from "$lib/components/chatSurface/types";
import type { AppLogEvent } from "./types";
import { createId } from "@paralleldrive/cuid2";
import { mutators } from "@reintersect/zero";
import { getContext, setContext } from "svelte";
import { analytics } from "$lib/analytics";
import { useChatInteraction } from "$lib/components/circleChat/chat/chatInteraction.svelte";
import { useZeroMutation } from "$lib/components/zero";

const APP_LOG_REACTIONS_KEY = Symbol("app-log-reactions");

interface CaptureOptions {
  readonly event: AppLogEvent;
  readonly action: ReactionAction;
  readonly emoji: string;
  readonly source: MessageReactionSource;
}

interface ReactOptions {
  readonly event: AppLogEvent;
  readonly emoji: string;
  readonly source: MessageReactionSource;
}

interface UnreactOptions {
  readonly event: AppLogEvent;
  readonly emoji: string;
}

const createAppLogReactions = () => {
  const interaction = useChatInteraction();
  const createOnPost = useZeroMutation(() => ({ mutator: mutators.postReaction.create }));
  const removeOnPost = useZeroMutation(() => ({ mutator: mutators.postReaction.delete }));
  const createOnComment = useZeroMutation(() => ({ mutator: mutators.commentReaction.create }));
  const removeOnComment = useZeroMutation(() => ({ mutator: mutators.commentReaction.delete }));

  const capture = ({ event: { target }, action, emoji, source }: CaptureOptions) => {
    if (target.kind === "post") {
      analytics.capture("post_reaction_selected", {
        action,
        post_id: target.postId,
        target_circle_id: interaction.teamId,
        emoji,
        source,
      });
      return;
    }

    analytics.capture("comment_reaction_selected", {
      action,
      comment_id: target.commentId,
      post_id: target.postId,
      target_circle_id: interaction.teamId,
      emoji,
      source,
    });
  };

  const react = ({ event, emoji, source }: ReactOptions) => {
    const { target } = event;
    const created = { emoji, id: createId(), createdAt: Date.now() };

    capture({ event, action: "add", emoji, source });

    if (target.kind === "post") void createOnPost.mutate({ ...created, postId: target.postId });
    else void createOnComment.mutate({ ...created, commentId: target.commentId });
  };

  const unreact = ({ event, emoji }: UnreactOptions) => {
    const { target } = event;

    capture({ event, action: "remove", emoji, source: "reaction_chip" });

    if (target.kind === "post") void removeOnPost.mutate({ emoji, postId: target.postId });
    else void removeOnComment.mutate({ emoji, commentId: target.commentId });
  };

  return { react, unreact };
};

type AppLogReactions = ReturnType<typeof createAppLogReactions>;

export const provideAppLogReactions = () =>
  setContext(APP_LOG_REACTIONS_KEY, createAppLogReactions());

export const useAppLogReactions = (event: () => AppLogEvent) => {
  const reactions =
    getContext<AppLogReactions | undefined>(APP_LOG_REACTIONS_KEY) ?? createAppLogReactions();

  return {
    react: (emoji: string, source: MessageReactionSource) =>
      reactions.react({ event: event(), emoji, source }),
    unreact: (emoji: string) => reactions.unreact({ event: event(), emoji }),
  };
};
