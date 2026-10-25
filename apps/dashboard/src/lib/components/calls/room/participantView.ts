import type { ParticipantKind, Track } from "livekit-client";
import type {
  CallConnectionQuality,
  CallParticipantKind,
  CallParticipantView,
  CallProfile,
} from "$lib/components/calls/types";
import type { CallNamePerspective } from "./types";
import { m } from "@reintersect/copy/messages";
import { CALL_AWAY_UNTIL_ATTRIBUTE, CALL_ROOM_ATTRIBUTE } from "@reintersect/effect/schema";
import { Match } from "effect";
import { buildAvatarSrcset } from "$lib/attachments/imageSources";

export interface PublicationLike {
  readonly source: string;
  readonly track?: Track;
  readonly isMuted: boolean;
}

export interface ParticipantLike {
  readonly identity: string;
  readonly name?: string;
  readonly sid: string;
  readonly isLocal: boolean;
  readonly attributes: Readonly<Record<string, string>>;
  readonly trackPublications: ReadonlyMap<string, PublicationLike>;
  readonly connectionQuality: string;
  readonly kind?: ParticipantKind;
}

export interface ParsedCallIdentity {
  readonly kind: CallParticipantKind;
  readonly id: string;
}

interface ToParticipantViewOptions {
  readonly participant: ParticipantLike;
  readonly localIdentity: string | null;
  readonly profiles: ReadonlyMap<string, CallProfile>;
  readonly speakingIdentities: ReadonlySet<string>;
  readonly perspective?: CallNamePerspective;
}

export interface PerspectiveNameOptions {
  readonly kind: CallParticipantKind;
  readonly name: string;
  readonly workspaceName: string | null | undefined;
  readonly perspective: CallNamePerspective;
}

export const NO_PERSPECTIVE: CallNamePerspective = { memberWorkspace: null, homeWorkspace: null };

const LIVEKIT_AGENT_KIND: ParticipantKind = 4;

const IDENTITY_PATTERN = /^(member|guest|agent|external|voice):(.+)$/u;

const QUALITIES = new Map<string, CallConnectionQuality>([
  ["excellent", "excellent"],
  ["good", "good"],
  ["poor", "poor"],
  ["lost", "lost"],
]);

const FALLBACK_NAMES: Record<CallParticipantKind, () => string> = {
  member: m.calls_stage_member_fallback_name,
  guest: m.calls_recap_guest_fallback_name,
  agent: m.calls_stage_agent_fallback_name,
  external: m.calls_recap_guest_fallback_name,
  voice: m.calls_stage_voice_fallback_name,
};

export const parseCallIdentity = (identity: string): ParsedCallIdentity => {
  const match = IDENTITY_PATTERN.exec(identity);
  const kind = match?.[1];
  const id = match?.[2];

  if (
    kind === "member" ||
    kind === "guest" ||
    kind === "agent" ||
    kind === "external" ||
    kind === "voice"
  )
    return { kind, id: id ?? "" };

  return { kind: "guest", id: identity };
};

export const isPersonParticipant = ({ kind }: Pick<ParticipantLike, "kind">) =>
  kind !== LIVEKIT_AGENT_KIND;

const nonEmpty = (value: string | null | undefined) =>
  value === null || value === undefined || value.trim() === "" ? undefined : value.trim();

const toQuality = (quality: string) => QUALITIES.get(quality) ?? "good";

const shownWorkspace = ({ kind, workspaceName, perspective }: PerspectiveNameOptions) =>
  Match.value(kind).pipe(
    Match.when("member", () => perspective.memberWorkspace),
    Match.when("external", () =>
      workspaceName === perspective.homeWorkspace ? null : nonEmpty(workspaceName),
    ),
    Match.orElse(() => null),
  );

export const perspectiveName = (options: PerspectiveNameOptions) => {
  const workspace = shownWorkspace(options);

  return workspace
    ? m.connect_calls_person_workspace({ name: options.name, workspace })
    : options.name;
};

export const externalWorkspaceOf = (
  participant: Pick<ParticipantLike, "identity" | "attributes">,
) =>
  parseCallIdentity(participant.identity).kind === "external"
    ? (nonEmpty(participant.attributes.workspace) ?? null)
    : null;

export const readAwayUntil = (attributes: Readonly<Record<string, string>>) => {
  const untilMs = Number(attributes[CALL_AWAY_UNTIL_ATTRIBUTE] ?? "");

  return Number.isSafeInteger(untilMs) && untilMs > 0 ? untilMs : null;
};

const findPublication = (participant: ParticipantLike, source: string) =>
  [...participant.trackPublications.values()].find((publication) => publication.source === source);

const liveTrack = (publication: PublicationLike | undefined) =>
  publication?.track !== undefined && !publication.isMuted ? publication.track : null;

interface ResolveNameOptions {
  readonly parsed: ParsedCallIdentity;
  readonly participant: ParticipantLike;
  readonly profile: CallProfile | undefined;
  readonly perspective: CallNamePerspective;
}

const resolveName = (options: ResolveNameOptions) => {
  const { parsed, participant, profile, perspective } = options;
  const ownName = nonEmpty(participant.name);
  const attributeName = nonEmpty(participant.attributes.name);
  const candidates = {
    member: [nonEmpty(profile?.name), ownName],
    guest: [attributeName, ownName],
    agent: [attributeName],
    external: [attributeName, ownName],
    voice: [attributeName, ownName],
  }[parsed.kind];
  const name =
    candidates.find((candidate) => candidate !== undefined) ?? FALLBACK_NAMES[parsed.kind]();
  const workspaceName = attributeName === undefined ? null : participant.attributes.workspace;

  return perspectiveName({ kind: parsed.kind, name, workspaceName, perspective });
};

export const toParticipantView = (options: ToParticipantViewOptions): CallParticipantView => {
  const {
    participant,
    localIdentity,
    profiles,
    speakingIdentities,
    perspective = NO_PERSPECTIVE,
  } = options;
  const parsed = parseCallIdentity(participant.identity);
  const memberId = parsed.kind === "member" ? parsed.id : null;
  const profile = memberId === null ? undefined : profiles.get(memberId);
  const camera = findPublication(participant, "camera");
  const microphone = findPublication(participant, "microphone");
  const cameraTrack = liveTrack(camera);
  const image = profile?.image ?? null;
  const imageTransformedAt = profile?.imageTransformedAt ?? null;

  return {
    identity: participant.identity,
    name: resolveName({ parsed, participant, profile, perspective }),
    kind: parsed.kind,
    memberId,
    image,
    imageTransformedAt,
    imageSrcset: buildAvatarSrcset({ image, imageTransformedAt }),
    isLocal: participant.isLocal || participant.identity === localIdentity,
    cameraTrack,
    screenTrack: liveTrack(findPublication(participant, "screen_share")),
    micTrack: microphone?.track ?? null,
    screenAudioTrack: findPublication(participant, "screen_share_audio")?.track ?? null,
    micEnabled: liveTrack(microphone) !== null,
    camEnabled: cameraTrack !== null,
    isSpeaking: speakingIdentities.has(participant.identity),
    quality: toQuality(participant.connectionQuality),
    awayUntilMs: readAwayUntil(participant.attributes),
    roomDevice: participant.attributes[CALL_ROOM_ATTRIBUTE] === "1",
  };
};
