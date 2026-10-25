import type { ParsedCallIdentity, ParsedVoiceIdentity } from "./types";
import { Option, pipe, Schema } from "effect";

const CallIdentityKindSchema = Schema.Literal("member", "guest", "agent", "external", "voice");

const IDENTITY_PATTERN = /^([a-z]+):(\S+)$/;

const VOICE_ID_PATTERN = /^([^:\s]+):(\d+)$/;

export const memberIdentity = (memberId: string) => `member:${memberId}`;

export const guestIdentity = (participantId: string) => `guest:${participantId}`;

export const agentIdentity = (id: string) => `agent:${id}`;

export const externalIdentity = (actorId: string) => `external:${actorId}`;

export const voiceIdentity = ({ deviceParticipantId, voiceIndex }: ParsedVoiceIdentity) =>
  `voice:${deviceParticipantId}:${voiceIndex}`;

const voiceParts = (id: string) =>
  pipe(
    Option.fromNullable(VOICE_ID_PATTERN.exec(id)),
    Option.map(
      ([, deviceParticipantId, index]): ParsedVoiceIdentity => ({
        deviceParticipantId,
        voiceIndex: Number(index),
      }),
    ),
  );

export const parseCallIdentity = (identity: string): Option.Option<ParsedCallIdentity> =>
  pipe(
    Option.fromNullable(IDENTITY_PATTERN.exec(identity)),
    Option.flatMap(([, kind, id]) =>
      pipe(
        Schema.decodeUnknownOption(CallIdentityKindSchema)(kind),
        Option.map((decoded) => ({ kind: decoded, id })),
      ),
    ),
    Option.filter(({ kind, id }) => kind !== "voice" || Option.isSome(voiceParts(id))),
  );

export const parseVoiceIdentity = (identity: string) =>
  pipe(
    parseCallIdentity(identity),
    Option.filter(({ kind }) => kind === "voice"),
    Option.flatMap(({ id }) => voiceParts(id)),
  );
