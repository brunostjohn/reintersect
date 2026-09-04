import type { CodingEvalCase } from "#evals/coding/cases";
import { Array } from "effect";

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

export const scoreCodingEvalTrace = (
  evalCase: CodingEvalCase,
  trace: CodingEvalTrace,
): CodingEvalScore => {
  const requiredCalled = evalCase.requiredTools.filter((tool) => trace.tools.includes(tool));
  const relevantCalls = trace.tools.filter((tool) => evalCase.requiredTools.includes(tool));
  const forbiddenCalls = trace.tools.filter((tool) => evalCase.forbiddenTools.includes(tool));
  const orderingValid = Array.every(evalCase.orderedTools, ([before, after]) => {
    const beforeIndex = before === undefined ? -1 : trace.tools.indexOf(before);
    const afterIndex = after === undefined ? -1 : trace.tools.indexOf(after);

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
