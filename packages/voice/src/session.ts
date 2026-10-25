import type { MatchDecision, SessionAssignmentInput, SpeakerLock } from "./types.ts";
import { Array, Option, Order } from "effect";
import { LOCK_AFTER } from "#constants";

interface AcceptedSpeaker {
  readonly speakerKey: string;
  readonly personId: string;
  readonly score: number;
}

export const INITIAL_LOCK: SpeakerLock = {
  personId: null,
  locked: false,
  streakPersonId: null,
  streak: 0,
};

export const advanceLock = (lock: SpeakerLock, decision: MatchDecision): SpeakerLock => {
  if (decision.kind !== "accept") return { ...lock, streakPersonId: null, streak: 0 };

  const streak = decision.personId === lock.streakPersonId ? lock.streak + 1 : 1;
  const reached = streak >= LOCK_AFTER;

  return {
    personId: !lock.locked || reached ? decision.personId : lock.personId,
    locked: lock.locked || reached,
    streakPersonId: decision.personId,
    streak,
  };
};

const keeperOrder = Order.combine(
  Order.reverse(Order.mapInput(Order.number, (speaker: AcceptedSpeaker) => speaker.score)),
  Order.mapInput(Order.string, (speaker: AcceptedSpeaker) => speaker.speakerKey),
);

export const assignSession = (inputs: ReadonlyArray<SessionAssignmentInput>) => {
  const accepted = Array.filterMap(inputs, ({ speakerKey, decision }) =>
    decision.kind === "accept"
      ? Option.some({ speakerKey, personId: decision.personId, score: decision.score })
      : Option.none(),
  );

  const outranked = (speaker: AcceptedSpeaker) =>
    Array.some(
      accepted,
      (other) => other.personId === speaker.personId && keeperOrder(other, speaker) < 0,
    );

  const resolve = ({ speakerKey, decision }: SessionAssignmentInput): MatchDecision =>
    decision.kind === "accept" &&
    outranked({ speakerKey, personId: decision.personId, score: decision.score })
      ? { ...decision, kind: "suggest" }
      : decision;

  return new Map(Array.map(inputs, (input) => [input.speakerKey, resolve(input)] as const));
};
