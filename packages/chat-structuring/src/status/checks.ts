import type { ChatMessage, SettledOutput, StatusOutput, StatusSet } from "#contract/index";
import type { ActedMessage, ChatWorkEvidence, SettledViolation, StatusViolation } from "./types.ts";
import { Array, Option } from "effect";
import { SETTLED_PROPOSALS_MAX } from "#contract/index";
import { actOver, asksPerson } from "./acted.ts";
import {
  doingEvidence,
  doingStatements,
  doneClosings,
  doneStatements,
  standingDone,
} from "./chatWork.ts";
import { isInferablePhase, phaseOfStatus } from "./phases.ts";
import { roomAsks } from "./room.ts";

const unknownIds = (ids: ReadonlyArray<string>, messages: ReadonlyArray<ChatMessage>) =>
  Array.filter(ids, (id) => !Array.some(messages, (message) => message.id === id));

const flag = <A extends StatusViolation | SettledViolation>(violation: A, broken: boolean) =>
  broken ? Option.some(violation) : Option.none();

const cited = (acted: ReadonlyArray<ActedMessage>, evidence: ReadonlyArray<string>) =>
  Array.filter(acted, ({ message }) => Array.contains(evidence, message.id));

const citesOpenRoomAsk = (acted: ReadonlyArray<ActedMessage>, evidence: ReadonlyArray<string>) =>
  Array.some(roomAsks(acted), ({ messageId }) => Array.contains(evidence, messageId));

const citedIn =
  (evidence: ReadonlyArray<string>) =>
  ({ message }: ActedMessage) =>
    Array.contains(evidence, message.id);

interface DoneViolationsOptions {
  readonly acted: ReadonlyArray<ActedMessage>;
  readonly evidence: ReadonlyArray<string>;
  readonly closesRequest: boolean;
}

const doneViolations = ({ acted, evidence, closesRequest }: DoneViolationsOptions) => {
  const counts = ({ shape }: ChatWorkEvidence) => closesRequest || shape !== "fulfilled";

  return Array.take(
    Array.getSomes([
      flag("doneWithoutFinish", doneStatements(acted, citedIn(evidence)).length === 0),
      flag("doneWithoutAck", !Array.some(doneClosings(acted, citedIn(evidence)), counts)),
      flag("doneReopened", !Array.some(standingDone(acted, citedIn(evidence)), counts)),
    ]),
    1,
  );
};

const doingViolations = (acted: ReadonlyArray<ActedMessage>, evidence: ReadonlyArray<string>) =>
  Array.take(
    Array.getSomes([
      flag("doingWithoutWork", doingStatements(acted, citedIn(evidence)).length === 0),
      flag("doingFinished", Option.isNone(doingEvidence(acted, citedIn(evidence)))),
    ]),
    1,
  );

export interface StatusCheckOptions {
  readonly output: StatusOutput;
  readonly statusSet: StatusSet;
  readonly messages: ReadonlyArray<ChatMessage>;
  readonly closesRequest?: boolean;
}

export const statusViolations = ({
  output,
  statusSet,
  messages,
  closesRequest = false,
}: StatusCheckOptions) => {
  const phase = phaseOfStatus(statusSet, output.statusId);
  const waiting = Option.contains(phase, "waiting");
  const acted = actOver(messages);
  const evidence = cited(acted, output.evidenceMessageIds);
  const room = waiting && output.waitingOnRoom && output.waitingOn.length === 0;

  return [
    ...Array.getSomes([
      flag("unknownStatus", Option.isNone(phase)),
      flag(
        "notInferable",
        Option.exists(phase, (value) => !isInferablePhase(value)),
      ),
      flag(
        "waitingWithoutPeople",
        waiting && output.waitingOn.length === 0 && !output.waitingOnRoom,
      ),
      flag("peopleWithoutWaiting", !waiting && output.waitingOn.length > 0),
      flag("roomWithoutWaiting", !waiting && output.waitingOnRoom),
      flag(
        "unknownEvidence",
        Array.isNonEmptyReadonlyArray(unknownIds(output.evidenceMessageIds, messages)),
      ),
      flag(
        "evidenceMissesPerson",
        waiting &&
          !Array.every(output.waitingOn, (personId) =>
            Array.some(evidence, (entry) => asksPerson(entry, personId)),
          ),
      ),
      flag("roomWithoutOpenAsk", room && !citesOpenRoomAsk(acted, output.evidenceMessageIds)),
    ]),
    ...(Option.contains(phase, "done")
      ? doneViolations({ acted, evidence: output.evidenceMessageIds, closesRequest })
      : []),
    ...(Option.contains(phase, "doing") ? doingViolations(acted, output.evidenceMessageIds) : []),
  ];
};

export interface FulfilledRequestOptions {
  readonly output: StatusOutput;
  readonly statusSet: StatusSet;
  readonly acted: ReadonlyArray<ActedMessage>;
  readonly replyIds: ReadonlyArray<string>;
}

export const closesFulfilledRequest = ({
  output,
  statusSet,
  acted,
  replyIds,
}: FulfilledRequestOptions) =>
  Option.contains(phaseOfStatus(statusSet, output.statusId), "done") &&
  Array.some(
    standingDone(acted, citedIn(output.evidenceMessageIds)),
    ({ shape, endsAt }) =>
      shape === "fulfilled" &&
      Option.exists(Array.get(acted, endsAt), ({ message }) =>
        Array.contains(replyIds, message.id),
      ),
  );

export interface SettledCheckOptions {
  readonly output: SettledOutput;
  readonly messages: ReadonlyArray<ChatMessage>;
}

export const settledViolations = ({ output, messages }: SettledCheckOptions) => {
  const { proposals } = output;
  const indexOf = (id: string) => Array.findFirstIndex(messages, (message) => message.id === id);
  const named = Array.flatMap(proposals, ({ proposalId, acceptanceIds, objectionIds }) => [
    proposalId,
    ...acceptanceIds,
    ...objectionIds,
  ]);
  const proposalIds = Array.map(proposals, ({ proposalId }) => proposalId);

  return Array.getSomes([
    flag("unknownMessage", Array.isNonEmptyReadonlyArray(unknownIds(named, messages))),
    flag("tooManyProposals", proposals.length > SETTLED_PROPOSALS_MAX),
    flag("duplicateProposal", Array.dedupe(proposalIds).length < proposalIds.length),
    flag(
      "notAfterProposal",
      Array.some(proposals, ({ proposalId, acceptanceIds, objectionIds }) =>
        Option.exists(indexOf(proposalId), (proposed) =>
          Array.some([...acceptanceIds, ...objectionIds], (id) =>
            Option.exists(indexOf(id), (index) => index <= proposed),
          ),
        ),
      ),
    ),
    flag(
      "emptyStatement",
      Array.some(proposals, ({ statement }) => statement.trim() === ""),
    ),
  ]);
};
