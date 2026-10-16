import type { TryAppPreviewOutput, TryAppPreviewRun } from "@reintersect/database/agentTranscript";
import type { TryAppPreviewRunRequest } from "./trySchemas";
import type { TryRefusal, TrySettlement, TryTarget } from "./types";
import { untrustedContent, untrustedText } from "@reintersect/effect/utils";
import { Array, Match, Option } from "effect";
import { TrySettlements } from "./trySettle";

export const tryRunOf = (run: TryAppPreviewRunRequest) =>
  Match.value(run).pipe(
    Match.discriminatorsExhaustive("kind")({
      command: ({ command }): TryAppPreviewRun => ({ kind: "command", name: command }),
      messageAction: ({ action }): TryAppPreviewRun => ({ kind: "messageAction", name: action }),
    }),
  );

const fenced = (source: string, text: string) =>
  text.length === 0 ? "" : untrustedContent({ source, text });

export const refusedOutput = (
  run: TryAppPreviewRun,
  { reason, message, findings }: TryRefusal,
): TryAppPreviewOutput => ({
  status: "failed",
  reason,
  run,
  ...Option.match(message, {
    onNone: () => ({}),
    onSome: (text) => ({ message: untrustedText(text) }),
  }),
  findings,
});

export interface SettledOutputOptions {
  readonly target: TryTarget;
  readonly run: TryAppPreviewRun;
  readonly settlement: TrySettlement;
}

export const settledOutput = ({ target, run, settlement }: SettledOutputOptions) => {
  const base = {
    appId: target.appId,
    appName: target.appName,
    versionId: target.versionId,
    versionNumber: target.versionNumber,
    run,
  };

  return TrySettlements.$match(settlement, {
    Failed: (refusal) => refusedOutput(run, refusal),
    Deferred: ({ visibility }): TryAppPreviewOutput => ({
      ...base,
      status: "deferred",
      visibility,
      text: "",
      updates: [],
      findings: [],
    }),
    Answered: (answer): TryAppPreviewOutput => ({
      ...base,
      status: answer.open ? "streaming" : "answered",
      visibility: answer.visibility,
      text: fenced(target.appName, answer.text),
      ...Option.match(answer.notice, {
        onNone: () => ({}),
        onSome: ({ tone, text }) => ({ notice: { tone, text: untrustedText(text) } }),
      }),
      ...Option.match(answer.block, {
        onNone: () => ({}),
        onSome: (block) => ({ block: { ...block, text: fenced(target.appName, block.text) } }),
      }),
      updates: Array.map(answer.updates, untrustedText),
      findings: answer.findings,
    }),
  });
};
