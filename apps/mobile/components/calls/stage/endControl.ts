import type { CallEndControl, CallParticipantView } from "@/components/calls/stage/types";

export const isLastMember = (participants: readonly CallParticipantView[]) =>
  !participants.some(({ isLocal, kind }) => !isLocal && kind === "member");

export interface EndControlOptions {
  readonly participants: readonly CallParticipantView[];
  readonly canEnd: boolean;
  readonly live: boolean;
}

export const endControl = ({ participants, canEnd, live }: EndControlOptions): CallEndControl => {
  const primary = live && isLastMember(participants);

  return {
    offered: live && (primary || canEnd),
    primary,
    alone: participants.every(({ isLocal }) => isLocal),
  };
};
