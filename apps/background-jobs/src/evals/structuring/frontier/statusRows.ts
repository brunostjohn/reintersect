import type {
  ChatMessage,
  SettledOutput,
  StatusOutput,
} from "@reintersect/chat-structuring/contract";
import type { SettledTrigger } from "@reintersect/chat-structuring/status";
import type { StatusCase } from "#evals/structuring/frontier/statusCases";
import type { StatusRead, StatusRow } from "#evals/structuring/status/score";
import type { CardReading } from "#evals/structuring/status/types";
import { agreedProposals, settledViolations } from "@reintersect/chat-structuring/status";
import { Array, Option, Record } from "effect";
import { nonEmptyMessages } from "#evals/structuring/cardTasks/conversation";
import { resolvedConversation } from "#evals/structuring/status/resolved";
import { anchorCheckOf } from "#evals/structuring/status/score";

export interface CaseOutputs {
  readonly statusCase: StatusCase;
  readonly status: Option.Option<StatusOutput>;
  readonly settled: Option.Option<SettledOutput>;
}

interface SettledTrace {
  readonly trigger: SettledTrigger;
  readonly implied: boolean | null;
  readonly agreed: boolean;
  readonly valid: boolean;
}

export interface FrontierStatusRow extends StatusRow {
  readonly withoutAgreement: StatusRead;
  readonly settled: SettledTrace | null;
}

const settledTraceOf = (reading: CardReading, messages: ReadonlyArray<ChatMessage>) =>
  Option.flatMap(Option.all({ ask: reading.ask, output: reading.settled }), ({ ask, output }) =>
    Option.map(
      nonEmptyMessages(messages),
      (window): SettledTrace => ({
        trigger: ask.trigger,
        implied: ask.trigger === "candidate" ? ask.candidate.implied : null,
        agreed: Array.isNonEmptyReadonlyArray(agreedProposals({ output, messages: window })),
        valid: settledViolations({ output, messages: window }).length === 0,
      }),
    ),
  );

interface ResolveOptions {
  readonly group: Array.NonEmptyReadonlyArray<CaseOutputs>;
  readonly withSettled: boolean;
}

const resolve = ({ group, withSettled }: ResolveOptions) => {
  const { script, expected } = Array.headNonEmpty(group).statusCase;

  return new Map(
    Array.map(
      resolvedConversation({
        script,
        conversation: expected.conversation,
        snapshots: Array.map(group, ({ statusCase, status, settled }) => ({
          atMs: statusCase.expected.atMs,
          status,
          settled: withSettled ? settled : Option.none(),
        })),
      }),
      (reading) => [reading.atMs, reading] as const,
    ),
  );
};

const byConversation = (outputs: ReadonlyArray<CaseOutputs>) =>
  Record.values(
    Array.groupBy(
      outputs,
      ({ statusCase }) => `${statusCase.expected.scriptId}/${statusCase.expected.conversation}`,
    ),
  );

const predictedRow = (statusCase: StatusCase, reading: CardReading): StatusRow => ({
  ...statusCase.expected,
  predicted: { phase: reading.phase, waitingOn: reading.waitingOn },
  anchor: anchorCheckOf({
    script: statusCase.script,
    conversation: statusCase.expected.conversation,
    expected: statusCase.expected.expected,
    reading,
  }),
});

const readOf = ({ phase, waitingOn }: CardReading): StatusRead => ({ phase, waitingOn });

const rowKey = ({
  scriptId,
  conversation,
  atMs,
}: Pick<StatusRow, "scriptId" | "conversation" | "atMs">) => `${scriptId}/${conversation}@${atMs}`;

const inCaseOrder = <R extends StatusRow>(
  outputs: ReadonlyArray<CaseOutputs>,
  rows: ReadonlyArray<R>,
) => {
  const keyed = new Map(Array.map(rows, (row) => [rowKey(row), row] as const));

  return Array.filterMap(outputs, ({ statusCase }) =>
    Option.fromNullable(keyed.get(rowKey(statusCase.expected))),
  );
};

export const predictedRows = (outputs: ReadonlyArray<CaseOutputs>) =>
  inCaseOrder(
    outputs,
    Array.flatMap(byConversation(outputs), (group) => {
      const readings = resolve({ group, withSettled: true });

      return Array.filterMap(group, ({ statusCase }) =>
        Option.map(Option.fromNullable(readings.get(statusCase.expected.atMs)), (reading) =>
          predictedRow(statusCase, reading),
        ),
      );
    }),
  );

export const frontierRows = (outputs: ReadonlyArray<CaseOutputs>) =>
  inCaseOrder(
    outputs,
    Array.flatMap(byConversation(outputs), (group) => {
      const withSettled = resolve({ group, withSettled: true });
      const withoutAgreement = resolve({ group, withSettled: false });

      return Array.filterMap(group, ({ statusCase }) =>
        Option.map(
          Option.all({
            reading: Option.fromNullable(withSettled.get(statusCase.expected.atMs)),
            unagreed: Option.fromNullable(withoutAgreement.get(statusCase.expected.atMs)),
          }),
          ({ reading, unagreed }): FrontierStatusRow => ({
            ...predictedRow(statusCase, reading),
            withoutAgreement: readOf(unagreed),
            settled: Option.getOrNull(
              settledTraceOf(
                reading,
                Option.match(statusCase.input, {
                  onNone: () => [],
                  onSome: ({ messages }) => messages,
                }),
              ),
            ),
          }),
        ),
      );
    }),
  );
