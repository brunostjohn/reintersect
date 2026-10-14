import type {
  ChatMessage,
  SettledOutput,
  StatusOutput,
} from "@reintersect/chat-structuring/contract";
import type { SettledTrigger } from "@reintersect/chat-structuring/status";
import type { AgreedJevThresholds } from "#circleChat/agreed/types";
import type { JevRecord } from "#evals/structuring/frontier/jev";
import type { StatusCase } from "#evals/structuring/frontier/statusCases";
import type { SecondKey } from "#evals/structuring/status/resolved";
import type { StatusRead, StatusRow } from "#evals/structuring/status/score";
import type { CardReading } from "#evals/structuring/status/types";
import { askedProposerId, settledViolations } from "@reintersect/chat-structuring/status";
import { Array, Option, Record } from "effect";
import { acceptsAgreement } from "#circleChat/agreed/questions";
import { nonEmptyMessages } from "#evals/structuring/cardTasks/conversation";
import { NO_SECOND_KEY, resolvedConversation } from "#evals/structuring/status/resolved";
import { anchorCheckOf } from "#evals/structuring/status/score";

export interface CaseOutputs {
  readonly statusCase: StatusCase;
  readonly status: Option.Option<StatusOutput>;
  readonly settled: Option.Option<SettledOutput>;
  readonly jev: ReadonlyArray<JevRecord>;
}

interface SettledTrace {
  readonly trigger: SettledTrigger;
  readonly implied: boolean | null;
  readonly agreed: boolean;
  readonly confidence: number;
  readonly validIgnoringConfidence: boolean;
}

export interface FrontierStatusRow extends StatusRow {
  readonly withoutJev: StatusRead;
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
        agreed: output.agreed,
        confidence: output.confidence,
        validIgnoringConfidence:
          settledViolations({
            output,
            messages: window,
            proposerId: askedProposerId({ ask, output, messages: window }),
            minConfidence: 0,
          }).length === 0,
      }),
    ),
  );

export const secondKeyFor = (
  group: ReadonlyArray<CaseOutputs>,
  thresholds: Option.Option<AgreedJevThresholds>,
): SecondKey =>
  Option.match(thresholds, {
    onNone: () => NO_SECOND_KEY,
    onSome: (passing) => {
      const byTime = new Map(
        Array.map(group, ({ statusCase, jev }) => [statusCase.expected.atMs, jev] as const),
      );

      return (atMs, candidate) =>
        Option.exists(
          Array.findFirst(
            byTime.get(atMs) ?? [],
            ({ proposalId }) => proposalId === candidate.proposalId,
          ),
          ({ answers }) => answers !== null && acceptsAgreement(answers, passing),
        );
    },
  });

interface ResolveOptions {
  readonly group: Array.NonEmptyReadonlyArray<CaseOutputs>;
  readonly withSettled: boolean;
  readonly confirms: SecondKey;
}

const resolve = ({ group, withSettled, confirms }: ResolveOptions) => {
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
        confirms,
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

export const predictedRows = (
  outputs: ReadonlyArray<CaseOutputs>,
  thresholds: Option.Option<AgreedJevThresholds>,
) =>
  inCaseOrder(
    outputs,
    Array.flatMap(byConversation(outputs), (group) => {
      const readings = resolve({
        group,
        withSettled: true,
        confirms: secondKeyFor(group, thresholds),
      });

      return Array.filterMap(group, ({ statusCase }) =>
        Option.map(Option.fromNullable(readings.get(statusCase.expected.atMs)), (reading) =>
          predictedRow(statusCase, reading),
        ),
      );
    }),
  );

export const frontierRows = (
  outputs: ReadonlyArray<CaseOutputs>,
  thresholds: AgreedJevThresholds,
) =>
  inCaseOrder(
    outputs,
    Array.flatMap(byConversation(outputs), (group) => {
      const withJev = resolve({
        group,
        withSettled: true,
        confirms: secondKeyFor(group, Option.some(thresholds)),
      });
      const withoutJev = resolve({ group, withSettled: true, confirms: NO_SECOND_KEY });
      const withoutAgreement = resolve({ group, withSettled: false, confirms: NO_SECOND_KEY });

      return Array.filterMap(group, ({ statusCase }) =>
        Option.map(
          Option.all({
            reading: Option.fromNullable(withJev.get(statusCase.expected.atMs)),
            unkeyed: Option.fromNullable(withoutJev.get(statusCase.expected.atMs)),
            unagreed: Option.fromNullable(withoutAgreement.get(statusCase.expected.atMs)),
          }),
          ({ reading, unkeyed, unagreed }): FrontierStatusRow => ({
            ...predictedRow(statusCase, reading),
            withoutJev: readOf(unkeyed),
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
