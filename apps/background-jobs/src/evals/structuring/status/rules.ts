import type { ScriptEvent } from "@reintersect/chat-structuring/script";
import type { StatusEvidence } from "@reintersect/chat-structuring/status";
import type { ConversationAtOptions } from "#evals/structuring/cardTasks/conversation";
import type { RefreshInput, RefreshOutputs } from "#evals/structuring/status/types";
import { eventsUntil } from "@reintersect/chat-structuring/script";
import { cuedRoomAskIds, deriveWaitingOn } from "@reintersect/chat-structuring/status";
import { Array, Match, Option } from "effect";
import { goldAt } from "#evals/structuring/assign/labels";
import { simulateCard } from "#evals/structuring/status/stateful";

interface EventEvidenceOptions extends ConversationAtOptions {
  readonly event: ScriptEvent;
  readonly members: ReadonlySet<string>;
}

const workState = {
  open: "started",
  merged: "succeeded",
  closed: "failed",
  in_progress: "started",
  done: "succeeded",
  canceled: "failed",
} as const;

const only = (entry: StatusEvidence): ReadonlyArray<StatusEvidence> => [entry];

const NONE: ReadonlyArray<StatusEvidence> = [];

const eventEvidence = ({ event, conversation, members }: EventEvidenceOptions) =>
  Match.value(event).pipe(
    Match.discriminatorsExhaustive("kind")({
      message: ({ id, atMs, authorId }) =>
        members.has(id)
          ? only({ _tag: "Message", atMs, authorId, acts: [], addressedTo: [] })
          : NONE,
      reaction: ({ atMs, actorId, messageId }) =>
        members.has(messageId) ? only({ _tag: "Reaction", atMs, actorId }) : NONE,
      edit: () => NONE,
      delete: () => NONE,
      correction: ({ atMs, actorId, correction }) =>
        correction.action === "status" && correction.conversation === conversation
          ? only({
              _tag: "Override",
              atMs,
              actorId,
              phase: correction.phase,
              waitingOn: correction.waitingOn,
            })
          : NONE,
      agentRun: (run) =>
        run.conversation === conversation
          ? only({
              _tag: "Work",
              atMs: run.atMs,
              workId: run.runId,
              source: "agentRun",
              state: run.state,
            })
          : NONE,
      call: ({ atMs, state, topics }) =>
        state === "ended" &&
        Array.some(topics, (topic) => topic.conversation === conversation && topic.agreed)
          ? only({
              _tag: "Inference",
              atMs,
              evidenceAtMs: atMs,
              source: "call",
              phase: "agreed",
              waitingOn: [],
              waitingOnRoom: false,
              evidenceMessageIds: [],
              confidence: 1,
            })
          : NONE,
      resource: (resource) =>
        resource.conversation === conversation
          ? only({
              _tag: "Work",
              atMs: resource.atMs,
              workId: resource.reference,
              source: resource.resource,
              state: workState[resource.state],
            })
          : NONE,
      decision: ({ atMs, decisionId, conversation: target }) =>
        target === conversation ? only({ _tag: "DecisionPublished", atMs, decisionId }) : NONE,
    }),
  );

export const statusEvidenceAt = (options: ConversationAtOptions) => {
  const { script, conversation, atMs } = options;
  const gold = goldAt(script);
  const events = eventsUntil(script, atMs);
  const members = new Set(
    Array.filterMap(events, (event) =>
      event.kind === "message" && gold(event.id, atMs) === conversation
        ? Option.some(event.id)
        : Option.none(),
    ),
  );

  return Array.flatMap(events, (event) => eventEvidence({ ...options, event, members }));
};

const rulesOutputs = ({ acted }: RefreshInput): RefreshOutputs => {
  const { waitingOn, evidence, roomAsks } = deriveWaitingOn(acted);
  const room = cuedRoomAskIds(roomAsks);
  const waitingOnRoom =
    !Array.isNonEmptyReadonlyArray(waitingOn) && Array.isNonEmptyReadonlyArray(room);

  return {
    status: Option.some({
      statusId:
        Array.isNonEmptyReadonlyArray(waitingOn) || waitingOnRoom ? "waiting" : "discussing",
      waitingOn,
      waitingOnRoom,
      evidenceMessageIds: waitingOnRoom
        ? room
        : Array.flatMap(evidence, ({ messageIds }) => messageIds),
      confidence: 1,
    }),
    settled: (ask) =>
      ask.trigger === "candidate"
        ? Option.some({
            proposals: [
              {
                proposalId: ask.candidate.proposalId,
                kind: "plan" as const,
                commits: true,
                acceptanceIds: Array.drop(ask.candidate.evidenceMessageIds, 1),
                objectionIds: [],
                statement: "The proposal the rules found",
              },
            ],
          })
        : Option.none(),
  };
};

export interface RulesReadingsOptions extends Omit<ConversationAtOptions, "atMs"> {
  readonly readings: ReadonlyArray<number>;
}

export const rulesReadings = ({ script, conversation, readings }: RulesReadingsOptions) => {
  const evidence = statusEvidenceAt({
    script,
    conversation,
    atMs: Array.reduce(readings, 0, (latest, atMs) => Math.max(latest, atMs)),
  });

  return simulateCard({
    script,
    conversation,
    evidence,
    refreshes: Array.filterMap(evidence, (entry) =>
      entry._tag === "Message" || entry._tag === "Reaction"
        ? Option.some(entry.atMs)
        : Option.none(),
    ),
    readings,
    outputsAt: rulesOutputs,
  });
};

export const rulesStatusAt = ({ atMs, ...options }: ConversationAtOptions) =>
  Array.head(rulesReadings({ ...options, readings: [atMs] }));
