import type { DispatchNotice, DispatchOutcome } from "@reintersect/tiptap/isomorphic/blockUiView";
import { dispatchFailureText, requestedUrlOf } from "@reintersect/tiptap/isomorphic/blockUiView";
import { getContext, setContext } from "svelte";

const CONTROL_GROUP_KEY: unique symbol = Symbol.for("@reintersect/tiptap/block-ui-control-group");

export class DispatchFeedback {
  #message = $state<DispatchNotice>();
  #openUrl = $state<string>();

  get message() {
    return this.#message;
  }

  get openUrl() {
    return this.#openUrl;
  }

  clear() {
    this.#message = undefined;
    this.#openUrl = undefined;
  }

  fail(text: string) {
    this.#message = { tone: "danger", text };
    this.#openUrl = undefined;
  }

  report(outcome: DispatchOutcome) {
    this.#message =
      outcome.status === "failed"
        ? { tone: "danger", text: dispatchFailureText(outcome.reason) }
        : outcome.notice;
    this.#openUrl = requestedUrlOf(outcome);
  }
}

export interface ControlGroup {
  readonly feedback: DispatchFeedback;
  readonly noteId: string;
}

export const setControlGroup = (group: ControlGroup) => setContext(CONTROL_GROUP_KEY, group);

export const useControlGroup = () => getContext<ControlGroup | undefined>(CONTROL_GROUP_KEY);
