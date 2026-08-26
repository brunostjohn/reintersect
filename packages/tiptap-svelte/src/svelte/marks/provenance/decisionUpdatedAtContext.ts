import { getContext, setContext } from "svelte";

const DECISION_UPDATED_AT_CONTEXT = Symbol("decisionUpdatedAt");

type DecisionUpdatedAt = () => number;

export const provideDecisionUpdatedAt = (updatedAt: DecisionUpdatedAt) =>
  setContext(DECISION_UPDATED_AT_CONTEXT, updatedAt);

export const useDecisionUpdatedAt = () =>
  getContext<DecisionUpdatedAt | undefined>(DECISION_UPDATED_AT_CONTEXT);
