import type { TrackReference } from "@livekit/react-native";
import type { Participant, Room } from "livekit-client";
import type {
  CallConnectionQuality,
  CallParticipantKind,
  CallParticipantView,
  CallScreenShare,
} from "@/components/calls/stage/types";
import { m } from "@reintersect/copy/messages";
import { Array, Option, pipe } from "effect";
import { ParticipantKind, Track } from "livekit-client";

const IDENTITY_PATTERN = /^(member|guest|agent|external):(.+)$/u;

const QUALITIES = new Map<string, CallConnectionQuality>([
  ["excellent", "excellent"],
  ["good", "good"],
  ["poor", "poor"],
  ["lost", "lost"],
]);

interface ParsedIdentity {
  readonly kind: CallParticipantKind;
  readonly id: string;
}

const parseIdentity = (identity: string): ParsedIdentity => {
  const match = IDENTITY_PATTERN.exec(identity);
  const kind = match?.[1];
  const id = match?.[2] ?? "";

  if (kind === "member" || kind === "guest" || kind === "agent" || kind === "external") {
    return { kind, id };
  }

  return { kind: "guest", id: identity };
};

const nonEmpty = (value: string | undefined) => {
  const trimmed = value?.trim() ?? "";

  return trimmed === "" ? null : trimmed;
};

const liveTrack = (participant: Participant, source: Track.Source): TrackReference | null => {
  const publication = participant.getTrackPublication(source);

  return publication?.track !== undefined && !publication.isMuted
    ? { participant, publication, source }
    : null;
};

export interface CallNamePerspective {
  readonly memberWorkspace: string | null;
  readonly homeWorkspace: string | null;
}

export interface PerspectiveNameOptions {
  readonly kind: CallParticipantKind;
  readonly name: string | null;
  readonly workspace: string | null;
  readonly perspective: CallNamePerspective;
}

const shownWorkspace = ({ kind, workspace, perspective }: PerspectiveNameOptions) => {
  if (kind === "member") return perspective.memberWorkspace;
  if (kind === "external" && workspace !== perspective.homeWorkspace) return workspace;

  return null;
};

export const perspectiveName = (options: PerspectiveNameOptions) => {
  const workspace = shownWorkspace(options);

  return options.name !== null && workspace
    ? m.connect_calls_person_workspace({ name: options.name, workspace })
    : options.name;
};

const workspaceOf = (participant: Participant) =>
  parseIdentity(participant.identity).kind === "external"
    ? nonEmpty(participant.attributes.workspace)
    : null;

interface ToViewOptions {
  readonly participant: Participant;
  readonly speaking: ReadonlySet<string>;
  readonly perspective: CallNamePerspective;
}

const toParticipantView = ({
  participant,
  speaking,
  perspective,
}: ToViewOptions): CallParticipantView => {
  const parsed = parseIdentity(participant.identity);

  return {
    identity: participant.identity,
    kind: parsed.kind,
    memberId: parsed.kind === "member" ? parsed.id : null,
    roomName: perspectiveName({
      kind: parsed.kind,
      name: nonEmpty(participant.attributes.name) ?? nonEmpty(participant.name),
      workspace: workspaceOf(participant),
      perspective,
    }),
    isLocal: participant.isLocal,
    camera: liveTrack(participant, Track.Source.Camera),
    screen: liveTrack(participant, Track.Source.ScreenShare),
    micEnabled: liveTrack(participant, Track.Source.Microphone) !== null,
    isSpeaking: speaking.has(participant.identity),
    quality: QUALITIES.get(participant.connectionQuality) ?? "good",
  };
};

export const participantsOf = (room: Room, memberWorkspace: string | null) => {
  const speaking = new Set(room.activeSpeakers.map(({ identity }) => identity));
  const perspective = { memberWorkspace, homeWorkspace: workspaceOf(room.localParticipant) };

  return pipe(
    [room.localParticipant, ...room.remoteParticipants.values()],
    Array.filter(({ kind }) => kind !== ParticipantKind.AGENT),
    Array.map((participant) => toParticipantView({ participant, speaking, perspective })),
  );
};

export const stageOrder = (participants: readonly CallParticipantView[]) => [
  ...Array.filter(participants, ({ isLocal }) => !isLocal),
  ...Array.filter(participants, ({ isLocal }) => isLocal),
];

export const screenShareOf = (participants: readonly CallParticipantView[]) =>
  pipe(
    participants,
    Array.findFirst(({ screen }) => screen !== null),
    Option.flatMap(({ identity, screen }) =>
      Option.map(Option.fromNullable(screen), (track): CallScreenShare => ({ identity, track })),
    ),
    Option.getOrNull,
  );

export const displayName = (
  participant: Pick<CallParticipantView, "memberId" | "roomName">,
  names: ReadonlyMap<string, string>,
) =>
  (participant.memberId === null ? undefined : names.get(participant.memberId)) ??
  participant.roomName ??
  m.calls_stage_presenter_fallback_name();
