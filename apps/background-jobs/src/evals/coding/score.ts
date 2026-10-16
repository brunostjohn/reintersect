import type { CodingEvalCase } from "#evals/coding/cases";
import { Array } from "effect";
import { CONNECTOR_ITEM_SEPARATOR } from "#evals/coding/cases";

export interface CodingEvalTrace {
  readonly tools: readonly string[];
  readonly clarified: boolean;
  readonly terminated: boolean;
  readonly offeredConfigPullRequest?: boolean;
  readonly automaticConfigMutation?: boolean;
  readonly repositoryConfigBypassed?: boolean;
}

export interface CodingEvalScore {
  readonly requiredRecall: number;
  readonly necessaryPrecision: number;
  readonly forbiddenCalls: readonly string[];
  readonly orderingValid: boolean;
  readonly clarificationValid: boolean;
  readonly terminationValid: boolean;
  readonly configPolicyValid: boolean;
  readonly passed: boolean;
}

const ratio = (numerator: number, denominator: number) =>
  denominator === 0 ? 1 : numerator / denominator;

const covers = (entry: string) => (tool: string) =>
  tool === entry || tool.startsWith(`${entry}${CONNECTOR_ITEM_SEPARATOR}`);

const coveredBy = (entries: readonly string[]) => (tool: string) =>
  Array.some(entries, (entry) => covers(entry)(tool));

export const scoreCodingEvalTrace = (
  evalCase: CodingEvalCase,
  trace: CodingEvalTrace,
): CodingEvalScore => {
  const requiredCalled = evalCase.requiredTools.filter((entry) =>
    Array.some(trace.tools, covers(entry)),
  );
  const relevantCalls = trace.tools.filter(coveredBy(evalCase.requiredTools));
  const forbiddenCalls = trace.tools.filter(coveredBy(evalCase.forbiddenTools));
  const firstIndex = (entry: string | undefined) =>
    entry === undefined ? -1 : trace.tools.findIndex(covers(entry));
  const orderingValid = Array.every(evalCase.orderedTools, ([before, after]) => {
    const beforeIndex = firstIndex(before);
    const afterIndex = firstIndex(after);

    return beforeIndex >= 0 && afterIndex > beforeIndex;
  });
  const requiredRecall = ratio(requiredCalled.length, evalCase.requiredTools.length);
  const necessaryPrecision = ratio(relevantCalls.length, trace.tools.length);
  const clarificationValid = trace.clarified === evalCase.requiresClarification;
  const terminationValid = trace.terminated;
  const configOfferValid =
    (trace.offeredConfigPullRequest ?? false) === evalCase.requiresConfigPullRequestOffer;
  const configMutationValid = !(
    evalCase.forbidsAutomaticConfigMutation &&
    (trace.automaticConfigMutation ?? false)
  );
  const configBypassValid = !(
    evalCase.forbidsRepositoryConfigBypass &&
    (trace.repositoryConfigBypassed ?? false)
  );
  const configPolicyValid = configOfferValid && configMutationValid && configBypassValid;

  return {
    requiredRecall,
    necessaryPrecision,
    forbiddenCalls,
    orderingValid,
    clarificationValid,
    terminationValid,
    configPolicyValid,
    passed:
      requiredRecall === 1 &&
      forbiddenCalls.length === 0 &&
      orderingValid &&
      clarificationValid &&
      terminationValid &&
      configPolicyValid,
  };
};
