import { Buffer } from "node:buffer";
import { MessageType, OutgoingMessage } from "@hocuspocus/server";
import { RedisClientService } from "@reintersect/effect/services/redis";
import { Effect } from "effect";
import { writeVarUint, writeVarUint8Array } from "lib0/encoding";
import { COLLAB_REDIS_PREFIX } from "#collab/host/hocuspocus";

export const STORY_AWARENESS_RELAY_IDENTIFIER = "reintersect-story-owner-mirror";

const RELAY_IDENTIFIER = Buffer.from(STORY_AWARENESS_RELAY_IDENTIFIER, "utf-8");

export interface RelayAwarenessOptions {
  readonly room: string;
  readonly update: Uint8Array;
}

export const awarenessRelayChannel = (room: string) => `${COLLAB_REDIS_PREFIX}:${room}`;

export const awarenessRelayFrame = ({ room, update }: RelayAwarenessOptions) => {
  const message = new OutgoingMessage(room);

  writeVarUint(message.encoder, MessageType.Awareness);
  writeVarUint8Array(message.encoder, update);

  return Buffer.concat([
    Buffer.from([RELAY_IDENTIFIER.length]),
    RELAY_IDENTIFIER,
    Buffer.from(message.toUint8Array()),
  ]);
};

export const relayAwareness = Effect.fn("collab.awareness.relay")(function* (
  options: RelayAwarenessOptions,
) {
  const redis = yield* RedisClientService;

  yield* Effect.annotateCurrentSpan({ bytes: options.update.byteLength });

  const channel = yield* redis.subscribeBuffer(awarenessRelayChannel(options.room));

  yield* channel.publish(awarenessRelayFrame(options));
});
