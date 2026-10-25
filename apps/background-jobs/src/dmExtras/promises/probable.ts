import type { VoiceResolution } from "@reintersect/voice";
import { isProbableResolution } from "@reintersect/voice";
import { Array, Option } from "effect";

export interface CreditedParticipant {
  readonly id: string;
  readonly voiceResolution: VoiceResolution | null;
}

export interface ProbableCreditOptions {
  readonly credited: ReadonlyArray<CreditedParticipant>;
  readonly citedSpeakerId: Option.Option<string>;
}

export const probableCredit = ({ credited, citedSpeakerId }: ProbableCreditOptions) => {
  const speaking = Array.filter(credited, ({ id }) => Option.contains(citedSpeakerId, id));
  const basis = Array.isNonEmptyReadonlyArray(speaking) ? speaking : credited;

  return (
    Array.isNonEmptyReadonlyArray(basis) &&
    Array.every(basis, ({ voiceResolution }) => isProbableResolution(voiceResolution))
  );
};
