import type { JSONContent } from "@tiptap/core";
import type { DecisionPost, DecisionRemovalTarget } from "./types";
import { getContext, setContext } from "svelte";
import { useFeatureFlag, useRemovePostDecision, useStartPostDecision } from "$lib/hooks";
import { useDecisionState } from "./useDecisionState.svelte";

const POST_DECISION_STATE_CTX_KEY = "postDecisionState";

class PostDecisionState {
  #post: DecisionPost;
  readonly #decisionState;
  readonly #decisionsFeatureFlag;
  readonly #startDecision;
  readonly #removeDecision;
  #starting;
  #removing;

  constructor(post: () => DecisionPost) {
    this.#post = $derived(post());
    this.#decisionState = useDecisionState(() => this.#post);
    this.#decisionsFeatureFlag = useFeatureFlag(
      () => "decisions",
      () => ({ inDevValue: true, fallbackValue: false }),
    );
    this.#startDecision = useStartPostDecision();
    this.#removeDecision = useRemovePostDecision();
    this.#starting = $state(false);
    this.#removing = $state(false);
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

  get removing() {
    return this.#removing;
  }

  async resolve(anchorReplyId: string | null = null, resolutionNote: JSONContent | null = null) {
    if (this.pending) return;

    this.#starting = true;
    try {
      return await this.#startDecision({
        postId: this.#post.id,
        anchorReplyId,
        resolutionNote,
      });
    } finally {
      this.#starting = false;
    }
  }

  resolveUsingReply(replyId: string) {
    return this.resolve(replyId, null);
  }

  async remove(target?: DecisionRemovalTarget) {
    if (this.#removing) return false;

    const expectedDecisionId = target
      ? target.expectedDecisionId
      : (this.#post.currentDecision?.id ?? null);
    const expectedDecisionRunId = target
      ? target.expectedDecisionRunId
      : (this.#post.latestDecisionRun?.id ?? null);
    if (expectedDecisionId === null && expectedDecisionRunId === null) return false;

    this.#removing = true;
    try {
      return await this.#removeDecision({
        postId: this.#post.id,
        expectedDecisionId,
        expectedDecisionRunId,
      });
    } finally {
      this.#removing = false;
    }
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
