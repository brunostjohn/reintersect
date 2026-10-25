import type { VoiceNumberParticipant } from "@reintersect/calls";
import { voiceDisplayNumbers } from "@reintersect/calls";
import { Array } from "effect";

interface NumberedParticipantsOptions<P extends VoiceNumberParticipant> {
  readonly participants: ReadonlyArray<P>;
}

export const numberedParticipants = <P extends VoiceNumberParticipant>({
  participants,
}: NumberedParticipantsOptions<P>) => {
  const voiceNumbers = voiceDisplayNumbers(participants);

  return Array.map(participants, (participant) => ({
    ...participant,
    voiceNumber: voiceNumbers.get(participant.id) ?? null,
  }));
};
