import { getContext, setContext } from "svelte";

const DECISION_CONTEXT = Symbol("decision");

interface DecisionContext {
  post: { title: unknown; aiGeneratedTitle?: string | null };
  decision: { updatedAt: number } | null;
}

export const provideDecisionContext = (context: () => DecisionContext) =>
  setContext(DECISION_CONTEXT, context);

export const useDecisionContext = () =>
  getContext<(() => DecisionContext) | undefined>(DECISION_CONTEXT);
