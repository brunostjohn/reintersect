import type { DecisionSource } from "$lib/analytics/types";
import type {
  DecisionPost,
  DecisionRemovalTarget,
  DecisionResolution,
  DecisionRunRecord,
  PublishedDecisionRecord,
} from "./types";
import { getContext, setContext } from "svelte";
import { analytics } from "$lib/analytics";
import { useFeatureFlag, useRemovePostDecision, useStartPostDecision } from "$lib/hooks";
import { asDecisionRunRecord, asPublishedDecisionRecord } from "./types";
import { useDecisionState } from "./useDecisionState.svelte";

const POST_DECISION_STATE_CTX_KEY = "postDecisionState";

export interface PostDecisionModel {
  readonly decision: PublishedDecisionRecord | null;
  readonly latestRun: DecisionRunRecord | null;
  readonly enabled: boolean;
  readonly loading: boolean;
  readonly pending: boolean;
  readonly failed: boolean;
  readonly decided: boolean;
  readonly removing: boolean;
  resolve: (resolution: DecisionResolution, source: DecisionSource) => Promise<boolean>;
  remove: (target?: DecisionRemovalTarget) => Promise<boolean>;
}

class PostDecisionState implements PostDecisionModel {
  #post: DecisionPost;
  readonly #writable;
  readonly #decisionState;
  readonly #decisionsFeatureFlag;
  readonly #startDecision;
  readonly #removeDecision;
  #starting;
  #removing;

  constructor(post: () => DecisionPost, writable: () => boolean) {
    this.#post = $derived(post());
    this.#writable = writable;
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
    return this.#writable() && (this.#decisionsFeatureFlag.flagValue || this.decided);
  }

  get decision() {
    return asPublishedDecisionRecord(this.#post.currentDecision);
  }

  get latestRun() {
    return asDecisionRunRecord(this.#post.latestDecisionRun);
  }

  get pending() {
    return this.#starting || this.#decisionState.pending;
  }

  get loading() {
    return this.#decisionState.loading;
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

  async resolve(resolution: DecisionResolution, source: DecisionSource) {
    if (
      this.loading ||
      this.#starting ||
      (this.#decisionState.pending && resolution.mode !== "reply_and_resolve")
    ) {
      analytics.capture("decision_request_blocked", { post_id: this.#post.id, source });
      return false;
    }

    this.#starting = true;
    try {
      return await this.#startDecision({
        postId: this.#post.id,
        teamId: this.#post.teamId,
        source,
        isUpdate: this.decided,
        ...resolution,
      });
    } finally {
      this.#starting = false;
    }
  }

  async remove(target?: DecisionRemovalTarget) {
    if (this.loading || this.#removing) return false;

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

export const providePostDecisionState = (post: () => DecisionPost, writable: () => boolean) =>
  setContext(POST_DECISION_STATE_CTX_KEY, new PostDecisionState(post, writable));

export const usePostDecisionState = () => {
  const decisionState = getContext<PostDecisionState | undefined>(POST_DECISION_STATE_CTX_KEY);
  if (decisionState === undefined) {
    throw new Error("Post decision state is only available within PostView");
  }
  return decisionState;
};
