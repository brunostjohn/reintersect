import type {
  CallEndControl,
  CallParticipantView,
  CallViewerKind,
} from "$lib/components/calls/types";

export interface EndControlOptions {
  readonly participants: readonly CallParticipantView[];
  readonly viewer: CallViewerKind;
  readonly canEnd: boolean;
  readonly live: boolean;
  readonly pending: boolean;
}

export const isLastMember = (participants: readonly CallParticipantView[]) =>
  !participants.some(({ isLocal, kind }) => !isLocal && kind === "member");

export const endControl = ({
  participants,
  viewer,
  canEnd,
  live,
  pending,
}: EndControlOptions): CallEndControl => {
  const primary = live && viewer === "member" && isLastMember(participants);

  return {
    offered: primary || canEnd,
    primary,
    alone: participants.every(({ isLocal }) => isLocal),
    pending,
  };
};
