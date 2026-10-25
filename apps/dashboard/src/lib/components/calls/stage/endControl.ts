import type {
  CallParticipantKind,
  CallParticipantView,
  CallViewerKind,
} from "$lib/components/calls/types";
import type { CallEndControl } from "./types";

export interface EndControlOptions {
  readonly participants: readonly CallParticipantView[];
  readonly viewer: CallViewerKind;
  readonly canEnd: boolean;
  readonly live: boolean;
  readonly pending: boolean;
}

const CIRCLE_SIDE: ReadonlySet<CallParticipantKind> = new Set(["member", "external"]);

export const isLastMember = (participants: readonly CallParticipantView[]) =>
  !participants.some(({ isLocal, kind }) => !isLocal && CIRCLE_SIDE.has(kind));

export const endControl = ({
  participants,
  viewer,
  canEnd,
  live,
  pending,
}: EndControlOptions): CallEndControl => {
  const primary = live && CIRCLE_SIDE.has(viewer) && isLastMember(participants);

  return {
    offered: primary || canEnd,
    primary,
    alone: participants.every(({ isLocal }) => isLocal),
    pending,
  };
};
