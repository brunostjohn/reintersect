import type { Awareness } from "y-protocols/awareness";
import { expect, layer } from "@effect/vitest";
import { Redis } from "@hocuspocus/extension-redis";
import { Hocuspocus, MessageType } from "@hocuspocus/server";
import { createId } from "@paralleldrive/cuid2";
import { RedisClientService } from "@reintersect/effect/services/redis";
import { RedisTestLayer } from "@reintersect/effect/test/redis";
import { Duration, Effect, Option, Schedule, TestServices } from "effect";
import { createDecoder, readVarString, readVarUint, readVarUint8Array } from "lib0/decoding";
import { applyAwarenessUpdate } from "y-protocols/awareness";
import { COLLAB_REDIS_PREFIX } from "#collab/host/hocuspocus";
import { MIRROR_ORIGIN } from "#collab/host/origins";
import { encodeAwarenessEntries } from "./awarenessCodec";
import {
  awarenessRelayChannel,
  awarenessRelayFrame,
  relayAwareness,
  STORY_AWARENESS_RELAY_IDENTIFIER,
} from "./awarenessRelay";

const MIRRORED = {
  user: { kind: "member", memberId: "member-ada", name: "Ada" },
  cursor: null,
  mirror: true,
};

const MIRRORED_CLIENT_ID = 4242;

const ARRIVAL_TIMEOUT = Duration.seconds(5);

const QUIET_WINDOW = Duration.millis(500);

const POLL_INTERVAL = Duration.millis(20);

const MIRRORED_UPDATE = encodeAwarenessEntries([
  { clientId: MIRRORED_CLIENT_ID, clock: 5, json: JSON.stringify(MIRRORED) },
]);

const roomName = () => `story/${createId()}/v/sigA@1`;

const replica = (name: string) =>
  Effect.flatMap(RedisClientService, (redis) =>
    Effect.acquireRelease(
      Effect.sync(
        () =>
          new Hocuspocus({
            name,
            quiet: true,
            extensions: [new Redis({ redis: redis.getConnection, prefix: COLLAB_REDIS_PREFIX })],
          }),
      ),
      (instance) => Effect.promise(() => instance.hooks("onDestroy", { instance })),
    ),
  );

const openRoom = (instance: Hocuspocus, room: string) =>
  Effect.acquireRelease(
    Effect.promise(() => instance.openDirectConnection(room)),
    (connection) => Effect.promise(() => connection.disconnect()),
  ).pipe(Effect.map((connection) => Option.getOrThrow(Option.fromNullable(connection.document))));

const mirroredWithin = (awareness: Awareness, within: Duration.Duration) =>
  Effect.sync(() => awareness.getStates().get(MIRRORED_CLIENT_ID)).pipe(
    Effect.flatMap(Effect.fromNullable),
    Effect.retry(Schedule.spaced(POLL_INTERVAL)),
    Effect.timeoutOption(within),
  );

layer(RedisTestLayer, { timeout: "120 seconds" })("awareness relay across replicas", (it) => {
  it("frames the update the way the Redis extension decodes it", () => {
    const room = roomName();
    const frame = awarenessRelayFrame({ room, update: MIRRORED_UPDATE });
    const identifierLength = frame[0] ?? 0;
    const decoder = createDecoder(frame.subarray(identifierLength + 1));

    expect(frame.toString("utf-8", 1, identifierLength + 1)).toBe(STORY_AWARENESS_RELAY_IDENTIFIER);
    expect(readVarString(decoder)).toBe(room);
    expect(readVarUint(decoder)).toBe(MessageType.Awareness);
    expect(readVarUint8Array(decoder)).toEqual(MIRRORED_UPDATE);
    expect(awarenessRelayChannel(room)).toBe(`${COLLAB_REDIS_PREFIX}:${room}`);
  });

  it.scoped("doesn't reach other replicas on its own when the owner replica has no clients", () =>
    Effect.gen(function* () {
      const room = roomName();
      const owner = yield* replica("owner");
      const peer = yield* replica("peer");
      const peerDoc = yield* openRoom(peer, room);
      const ownerDoc = yield* openRoom(owner, room);

      applyAwarenessUpdate(ownerDoc.awareness, MIRRORED_UPDATE, MIRROR_ORIGIN);

      const arrived = yield* mirroredWithin(peerDoc.awareness, QUIET_WINDOW);

      expect(Option.isNone(arrived)).toBe(true);
    }).pipe(TestServices.provideLive),
  );

  it.scoped("reaches another replica's room once the owner relays it", () =>
    Effect.gen(function* () {
      const room = roomName();
      const owner = yield* replica("owner");
      const peer = yield* replica("peer");
      const peerDoc = yield* openRoom(peer, room);
      const ownerDoc = yield* openRoom(owner, room);

      applyAwarenessUpdate(ownerDoc.awareness, MIRRORED_UPDATE, MIRROR_ORIGIN);
      yield* relayAwareness({ room, update: MIRRORED_UPDATE });

      const arrived = yield* mirroredWithin(peerDoc.awareness, ARRIVAL_TIMEOUT);

      expect(arrived).toEqual(Option.some(MIRRORED));
      expect(peerDoc.awareness.meta.get(MIRRORED_CLIENT_ID)?.clock).toBe(5);
      expect(ownerDoc.awareness.meta.get(MIRRORED_CLIENT_ID)?.clock).toBe(5);
    }).pipe(TestServices.provideLive),
  );

  it.scoped("hands a replica that opens a room late the states other replicas hold", () =>
    Effect.gen(function* () {
      const room = roomName();
      const owner = yield* replica("owner");
      const peer = yield* replica("peer");
      const peerDoc = yield* openRoom(peer, room);

      applyAwarenessUpdate(peerDoc.awareness, MIRRORED_UPDATE, MIRROR_ORIGIN);

      const ownerDoc = yield* openRoom(owner, room);
      const arrived = yield* mirroredWithin(ownerDoc.awareness, ARRIVAL_TIMEOUT);

      expect(arrived).toEqual(Option.some(MIRRORED));
    }).pipe(TestServices.provideLive),
  );
});
