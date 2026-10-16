import type { ActionRefAttr, InputScope } from "@reintersect/tiptap/isomorphic/blockUi";
import type { IntegrationBlockInputValue } from "@reintersect/tiptap/isomorphic/blockUiView";
import { useBlockForm, useBlockSession, useBlockStore } from "@/components/blocks/core/context";
import { useDispatchFeedback } from "@/components/blocks/core/feedback";
import { useSharedDraft } from "./useSharedDraft";

export interface ScopedInputAttrs {
  readonly input: string;
  readonly scope: InputScope;
  readonly onChange?: ActionRefAttr;
}

export const useScopedInput = <Value extends IntegrationBlockInputValue>(
  attrs: ScopedInputAttrs | undefined,
) => {
  const session = useBlockSession();
  const store = useBlockStore();
  const form = useBlockForm();
  const feedback = useDispatchFeedback();
  const shared = useSharedDraft<Value>(session.block?.revision);
  const { writable } = session;

  const commit = async (next: Value) => {
    if (!(attrs && writable)) return;
    if (form) {
      store.set(attrs.input, next);
      return;
    }
    if (attrs.scope === "viewer") session.setViewerValue(attrs.input, next);
    else shared.set(next);
    if (!attrs.onChange) return;

    feedback.clear();
    const outcome = await session.dispatch(attrs.onChange.ref, { [attrs.input]: next });
    feedback.report(outcome);
    if (outcome.status === "failed" && attrs.scope === "shared") shared.clear();
  };

  return {
    session,
    store,
    form,
    feedback,
    writable,
    draft: shared.current,
    error: attrs && form ? store.error(attrs.input) : undefined,
    reason: session.mode.kind === "cannot-act" && !form ? session.mode.reason : undefined,
    commit,
  };
};
