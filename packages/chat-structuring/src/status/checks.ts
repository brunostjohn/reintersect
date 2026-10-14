import type { ChatMessage, SettledOutput, StatusOutput, StatusSet } from "#contract/index";
import type { ActedMessage, SettledViolation, StatusViolation } from "./types.ts";
import { Array, Option, pipe } from "effect";
import { AGREEMENT_EMOJI } from "#acts/index";
import { actOver, asksPerson } from "./acted.ts";
import { isInferablePhase, phaseOfStatus } from "./phases.ts";
import { roomAsks } from "./room.ts";

export const AGREED_MIN_CONFIDENCE = 0.8;

const unknownIds = (ids: ReadonlyArray<string>, messages: ReadonlyArray<ChatMessage>) =>
  Array.filter(ids, (id) => !Array.some(messages, (message) => message.id === id));

const flag = <A extends StatusViolation | SettledViolation>(violation: A, broken: boolean) =>
  broken ? Option.some(violation) : Option.none();

const cited = (acted: ReadonlyArray<ActedMessage>, evidence: ReadonlyArray<string>) =>
  Array.filter(acted, ({ message }) => Array.contains(evidence, message.id));

const citesOpenRoomAsk = (acted: ReadonlyArray<ActedMessage>, evidence: ReadonlyArray<string>) =>
  Array.some(roomAsks(acted), ({ messageId }) => Array.contains(evidence, messageId));

export interface StatusCheckOptions {
  readonly output: StatusOutput;
  readonly statusSet: StatusSet;
  readonly messages: ReadonlyArray<ChatMessage>;
}

export const statusViolations = ({ output, statusSet, messages }: StatusCheckOptions) => {
  const phase = phaseOfStatus(statusSet, output.statusId);
  const waiting = Option.contains(phase, "waiting");
  const acted = actOver(messages);
  const evidence = cited(acted, output.evidenceMessageIds);
  const room = waiting && output.waitingOnRoom && output.waitingOn.length === 0;

  return Array.getSomes([
    flag("unknownStatus", Option.isNone(phase)),
    flag(
      "notInferable",
      Option.exists(phase, (value) => !isInferablePhase(value)),
    ),
    flag("waitingWithoutPeople", waiting && output.waitingOn.length === 0 && !output.waitingOnRoom),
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
  ]);
};

export interface SettledCheckOptions {
  readonly output: SettledOutput;
  readonly messages: Array.NonEmptyReadonlyArray<ChatMessage>;
  readonly proposerId?: string;
  readonly minConfidence?: number;
}

export const settledViolations = ({
  output,
  messages,
  proposerId = Array.headNonEmpty(messages).authorId,
  minConfidence = AGREED_MIN_CONFIDENCE,
}: SettledCheckOptions) => {
  const backers = pipe(
    Array.filter(messages, ({ id }) => Array.contains(output.evidenceMessageIds, id)),
    Array.flatMap(({ authorId, reactions }) => [
      authorId,
      ...pipe(
        reactions,
        Array.filter(({ emoji }) => AGREEMENT_EMOJI.test(emoji)),
        Array.flatMap(({ actorIds }) => actorIds),
      ),
    ]),
  );

  return output.agreed
    ? Array.getSomes([
        flag("noEvidence", output.evidenceMessageIds.length === 0),
        flag(
          "unknownEvidence",
          Array.isNonEmptyReadonlyArray(unknownIds(output.evidenceMessageIds, messages)),
        ),
        flag("onlyProposer", !Array.some(backers, (backer) => backer !== proposerId)),
        flag("belowConfidence", output.confidence < minConfidence),
      ])
    : [];
};
