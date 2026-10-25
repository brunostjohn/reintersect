import type { VoiceResolution } from "@reintersect/voice";
import type { VoiceDisplayState } from "./types";
import { isHeldResolution, isProbableResolution } from "@reintersect/voice";
import { Array, Option, Order, pipe } from "effect";

const STATE_STRENGTH: Readonly<Record<VoiceDisplayState, number>> = {
  named: 0,
  probable: 1,
  suggested: 2,
  unnamed: 3,
};

export const voiceDisplayState = (
  resolution: VoiceResolution | null,
  name: string | null,
): VoiceDisplayState => {
  if (name === null) return "unnamed";
  if (isHeldResolution(resolution)) return "named";
  if (isProbableResolution(resolution)) return "probable";

  return resolution === "pending" ? "suggested" : "unnamed";
};

export const countsAsPerson = (state: VoiceDisplayState) =>
  state === "named" || state === "probable";

export interface PersonVoice {
  readonly personId: string | null;
  readonly state: VoiceDisplayState;
}

const personOf = ({ personId, state }: PersonVoice) =>
  Option.filter(Option.fromNullable(personId), () => countsAsPerson(state));

const strongestFirst = Order.mapInput(
  Order.number,
  ({ state }: PersonVoice) => STATE_STRENGTH[state],
);

export const oneVoicePerPerson = <TVoice extends PersonVoice>(voices: ReadonlyArray<TVoice>) =>
  Array.filter(voices, (voice) =>
    Option.match(personOf(voice), {
      onNone: () => true,
      onSome: (personId) =>
        pipe(
          Array.filter(voices, (other) => Option.contains(personOf(other), personId)),
          Array.sort(strongestFirst),
          Array.head,
          Option.contains(voice),
        ),
    }),
  );
