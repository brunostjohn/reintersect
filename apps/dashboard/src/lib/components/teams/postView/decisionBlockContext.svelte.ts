import type { PublicLinkEntry } from "@reintersect/effect/publicLinks";
import type { PostDecisionModel } from "./postDecisionState.svelte";
import type { DecisionRemovalTarget } from "./types";
import { getContext, setContext } from "svelte";

const DECISION_BLOCK_CONTEXT = Symbol("decisionBlock");

export type DecisionPublicLinkEntry = Extract<PublicLinkEntry, "decision_menu" | "decision_chip">;

export interface DecisionPublicLink {
  readonly shared: boolean;
  readonly shareable: boolean;
  open: (entry: DecisionPublicLinkEntry) => void;
}

interface DecisionBlockContextOptions {
  decisions: () => PostDecisionModel;
  onUpdate: (intent: "retry" | "update") => void;
  onRequestRemove: (target: DecisionRemovalTarget) => void;
  publicLink?: () => DecisionPublicLink | undefined;
}

class DecisionBlockContext {
  readonly #options: DecisionBlockContextOptions;

  constructor(options: DecisionBlockContextOptions) {
    this.#options = options;
  }

  get decision() {
    return this.#options.decisions().decision;
  }

  get latestRun() {
    return this.#options.decisions().latestRun;
  }

  get isPending() {
    return this.#options.decisions().pending;
  }

  get isFailed() {
    return this.#options.decisions().failed;
  }

  get enabled() {
    return this.#options.decisions().enabled;
  }

  get loading() {
    return this.#options.decisions().loading;
  }

  get removing() {
    return this.#options.decisions().removing;
  }

  get publicLink() {
    return this.#options.publicLink?.();
  }

  get updating() {
    return this.isPending && this.latestRun?.status !== "publishing";
  }

  get dockedStatus() {
    return (
      this.decision !== null &&
      this.latestRun !== null &&
      this.latestRun.status !== "publishing" &&
      (this.updating || this.isFailed)
    );
  }

  get pendingStatus() {
    return (
      this.decision === null &&
      this.latestRun !== null &&
      this.latestRun.status !== "publishing" &&
      this.isPending
    );
  }

  get standaloneStatus() {
    return (
      this.latestRun !== null && (this.pendingStatus || (this.decision === null && this.isFailed))
    );
  }

  get visible() {
    return this.decision !== null || this.standaloneStatus;
  }

  get displayState() {
    if (this.decision !== null) return "published";
    if (this.latestRun?.status === "insufficient") return "insufficient";
    if (this.isFailed) return "failed";

    return "pending";
  }

  retry() {
    this.#options.onUpdate("retry");
  }

  update() {
    this.#options.onUpdate("update");
  }

  requestRemove() {
    this.#options.onRequestRemove({
      expectedDecisionId: this.decision?.id ?? null,
      expectedDecisionRunId: this.latestRun?.id ?? null,
    });
  }

  cancelPending() {
    const run = this.latestRun;
    if (run === null) return;

    return this.#options.decisions().remove({
      expectedDecisionId: null,
      expectedDecisionRunId: run.id,
    });
  }
}

export const provideDecisionBlockContext = (options: DecisionBlockContextOptions) =>
  setContext(DECISION_BLOCK_CONTEXT, new DecisionBlockContext(options));

export const useDecisionBlockContext = () => {
  const context = getContext<DecisionBlockContext | undefined>(DECISION_BLOCK_CONTEXT);
  if (context === undefined) {
    throw new Error("Decision block context is unavailable");
  }

  return context;
};
