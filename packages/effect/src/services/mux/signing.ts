import type { Mux as MuxClient } from "@mux/mux-node";
import type { FetchTextTrackOptions, SignedThumbnailOptions } from "./types";
import { Duration, Effect, Redacted } from "effect";
import { toMuxError } from "./errors";
import { MUX_PLAYBACK_TOKEN_TTL } from "./settings";

export interface MuxSigningKey {
  readonly keyId: string;
  readonly privateKey: Redacted.Redacted<string>;
}

interface MuxTokenClaims {
  readonly type: "video" | "thumbnail" | "storyboard";
  readonly params?: Record<string, string>;
}

export const makePlaybackSigner =
  (client: MuxClient, key: MuxSigningKey) =>
  (playbackId: string, { type, params }: MuxTokenClaims) =>
    Effect.tryPromise({
      try: () =>
        client.jwt.signPlaybackId(playbackId, {
          type,
          keyId: key.keyId,
          keySecret: Redacted.value(key.privateKey),
          expiration: `${Duration.toSeconds(MUX_PLAYBACK_TOKEN_TTL)}s`,
          params,
        }),
      catch: toMuxError("signPlayback"),
    });

export const thumbnailClaims = ({
  timeSeconds,
  width,
}: Pick<SignedThumbnailOptions, "timeSeconds" | "width">): MuxTokenClaims => ({
  type: "thumbnail",
  params: { time: String(timeSeconds), width: String(width) },
});

export const thumbnailUrl = (options: SignedThumbnailOptions, token: string) =>
  `https://image.mux.com/${options.playbackId}/thumbnail.${options.format}?token=${token}`;

export const staticRenditionUrl = (playbackId: string, token: string) =>
  `https://stream.mux.com/${playbackId}/highest.mp4?token=${token}`;

export const textTrackUrl = (options: FetchTextTrackOptions, token: string) =>
  `https://stream.mux.com/${options.playbackId}/text/${options.trackId}.vtt?token=${token}`;
