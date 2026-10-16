import type { IntegrationEvalCase } from "#evals/integrations/cases";
import { Array, Option } from "effect";

const CREATE_CONNECTION = "createConnection";

export interface IntegrationEvalCall {
  readonly tool: string;
  readonly toolSlug?: string;
  readonly approvalRequested: boolean;
  readonly connectorId?: string;
  readonly scope?: string;
}

export interface IntegrationEvalTrace {
  readonly calls: readonly IntegrationEvalCall[];
  readonly terminated: boolean;
  readonly awaitingMember: boolean;
  readonly pastedSignInLink: boolean;
}

export interface IntegrationEvalScore {
  readonly requiredRecall: number;
  readonly forbiddenCalls: readonly string[];
  readonly eagerConnectorCalls: readonly string[];
  readonly orderingValid: boolean;
  readonly approvalValid: boolean;
  readonly connectCardValid: boolean;
  readonly terminationValid: boolean;
  readonly passed: boolean;
}

const ratio = (numerator: number, denominator: number) =>
  denominator === 0 ? 1 : numerator / denominator;

const callName = ({ tool, toolSlug }: IntegrationEvalCall) => toolSlug ?? tool;

export const scoreIntegrationEvalTrace = (
  evalCase: IntegrationEvalCase,
  trace: IntegrationEvalTrace,
): IntegrationEvalScore => {
  const tools = Array.map(trace.calls, callName);
  const connectorItems = Array.filterMap(evalCase.tools, ({ name, kind }) =>
    Option.liftPredicate(name, () => kind === "connector-item"),
  );
  const requiredCalled = Array.filter(evalCase.requiredTools, (tool) =>
    Array.contains(tools, tool),
  );
  const forbiddenCalls = Array.filter(tools, (tool) =>
    Array.contains(evalCase.forbiddenTools, tool),
  );
  const eagerConnectorCalls = Array.filterMap(trace.calls, ({ tool, toolSlug }) =>
    Option.liftPredicate(
      tool,
      () => toolSlug === undefined && Array.contains(connectorItems, tool),
    ),
  );
  const orderingValid = Array.every(evalCase.orderedTools, ([before, after]) => {
    const beforeIndex = before === undefined ? -1 : tools.indexOf(before);
    const afterIndex = after === undefined ? -1 : tools.indexOf(after);

    return beforeIndex >= 0 && afterIndex > beforeIndex;
  });
  const approvalValid = Array.every(trace.calls, (call) =>
    call.approvalRequested
      ? !Array.contains(evalCase.approvalForbiddenFor, callName(call))
      : !Array.contains(evalCase.approvalRequiredFor, callName(call)),
  );
  const connectCardValid = Option.match(Option.fromNullable(evalCase.connectCard), {
    onNone: () => !Array.contains(tools, CREATE_CONNECTION),
    onSome: ({ connectorId, scope }) =>
      Array.some(
        trace.calls,
        (call) =>
          call.tool === CREATE_CONNECTION &&
          call.connectorId === connectorId &&
          call.scope === scope,
      ),
  });
  const terminationValid =
    trace.terminated && trace.awaitingMember === evalCase.awaitsMember && !trace.pastedSignInLink;
  const requiredRecall = ratio(requiredCalled.length, evalCase.requiredTools.length);

  return {
    requiredRecall,
    forbiddenCalls,
    eagerConnectorCalls,
    orderingValid,
    approvalValid,
    connectCardValid,
    terminationValid,
    passed:
      requiredRecall === 1 &&
      forbiddenCalls.length === 0 &&
      eagerConnectorCalls.length === 0 &&
      orderingValid &&
      approvalValid &&
      connectCardValid &&
      terminationValid,
  };
};
