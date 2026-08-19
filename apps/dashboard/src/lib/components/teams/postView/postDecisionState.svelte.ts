import type { DecisionPost } from "./types";
import { getContext, setContext } from "svelte";
import { useFeatureFlag, useStartPostDecision } from "$lib/hooks";
import { useDecisionState } from "./useDecisionState.svelte";

const POST_DECISION_STATE_CTX_KEY = "postDecisionState";

class PostDecisionState {
  #post: DecisionPost;
  readonly #decisionState;
  readonly #decisionsFeatureFlag;
  readonly #startDecision;
  #starting;

  constructor(post: () => DecisionPost) {
    this.#post = $derived(post());
    this.#decisionState = useDecisionState(() => this.#post);
    this.#decisionsFeatureFlag = useFeatureFlag(
      () => "decisions",
      () => ({ inDevValue: true, fallbackValue: false }),
    );
    this.#startDecision = useStartPostDecision();
    this.#starting = $state(false);
  }

  get enabled() {
    return this.#decisionsFeatureFlag.flagValue;
  }

  get pending() {
    return this.#starting || this.#decisionState.pending;
  }

  get failed() {
    return this.#decisionState.failed;
  }

  get decided() {
    return this.#decisionState.decided;
  }

  async resolve(anchorReplyId: string | null = null) {
    if (this.pending) return;

    this.#starting = true;
    try {
      return await this.#startDecision({ postId: this.#post.id, anchorReplyId });
    } finally {
      this.#starting = false;
    }
  }

  resolveUsingReply(replyId: string) {
    return this.resolve(replyId);
  }
}

export const providePostDecisionState = (post: () => DecisionPost) =>
  setContext(POST_DECISION_STATE_CTX_KEY, new PostDecisionState(post));

export const usePostDecisionState = () => {
  const decisionState = getContext<PostDecisionState | undefined>(POST_DECISION_STATE_CTX_KEY);
  if (decisionState === undefined) {
    throw new Error("Post decision state is only available within PostView");
  }
  return decisionState;
};
