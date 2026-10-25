import { createUlid, decodeUlidTime, isUlid } from "@reintersect/database/ulid";
import { Option, pipe } from "effect";

export const STORED_VOICE_CLIP_PREFIX = "voice/clips/";

const STORED_VOICE_CLIP_PATTERN = /^voice\/clips\/([^/]+)\/([^/]+)\.wav$/u;

export const isStoredVoiceClipKey = (clipKey: string) =>
  clipKey.startsWith(STORED_VOICE_CLIP_PREFIX);

export interface StoredVoiceClipKeyOptions {
  readonly organizationId: string;
  readonly createdAtMs: number;
}

export const storedVoiceClipKey = ({ organizationId, createdAtMs }: StoredVoiceClipKeyOptions) =>
  `${STORED_VOICE_CLIP_PREFIX}${organizationId}/${createUlid(createdAtMs)}.wav`;

export const parseStoredVoiceClipKey = (clipKey: string) =>
  pipe(
    Option.fromNullable(STORED_VOICE_CLIP_PATTERN.exec(clipKey)),
    Option.flatMap(([, organizationId = "", id = ""]) =>
      Option.liftPredicate({ organizationId, id }, () => isUlid(id)),
    ),
    Option.map(({ organizationId, id }) => ({
      organizationId,
      clipKey,
      createdAtMs: decodeUlidTime(id),
    })),
  );
