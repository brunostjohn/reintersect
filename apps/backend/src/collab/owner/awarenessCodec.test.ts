import { describe, expect, it } from "@effect/vitest";
import { Array, Effect } from "effect";
import { Awareness, applyAwarenessUpdate, encodeAwarenessUpdate } from "y-protocols/awareness";
import * as Y from "yjs";
import { MIRROR_ORIGIN } from "#collab/host/origins";
import {
  agentClientId,
  encodeAwarenessEntries,
  fnv32,
  mirrorClientId,
  REMOVED_AWARENESS_JSON,
} from "./awarenessCodec";

interface AwarenessChange {
  readonly added: ReadonlyArray<number>;
  readonly updated: ReadonlyArray<number>;
  readonly removed: ReadonlyArray<number>;
}

const scopedAwareness = Effect.acquireRelease(
  Effect.sync(() => new Awareness(new Y.Doc())),
  (awareness) =>
    Effect.sync(() => {
      awareness.destroy();
      awareness.doc.destroy();
    }),
);

const ADA = { user: { kind: "member", memberId: "member-ada", name: "Ada" }, cursor: null };

const GRACE = { user: { kind: "member", memberId: "member-grace", name: "Grace" }, cursor: null };

describe("awareness codec", () => {
  it.scoped("writes the update y-protocols reads back as each client's state", () =>
    Effect.gen(function* () {
      const awareness = yield* scopedAwareness;
      const entries = [
        { clientId: 11, clock: 1, json: JSON.stringify(ADA) },
        { clientId: 1_765_432_100, clock: 1_761_300_000_000, json: JSON.stringify(GRACE) },
      ];

      applyAwarenessUpdate(awareness, encodeAwarenessEntries(entries), MIRROR_ORIGIN);

      expect(awareness.getStates().get(11)).toEqual(ADA);
      expect(awareness.getStates().get(1_765_432_100)).toEqual(GRACE);
      expect(awareness.meta.get(1_765_432_100)?.clock).toBe(1_761_300_000_000);
      expect(encodeAwarenessUpdate(awareness, [11, 1_765_432_100])).toEqual(
        encodeAwarenessEntries(entries),
      );
    }),
  );

  it.scoped("removes a state on a later null entry and ignores one that isn't newer", () =>
    Effect.gen(function* () {
      const awareness = yield* scopedAwareness;
      const changes: Array<readonly [AwarenessChange, unknown]> = [];

      awareness.on("change", (change: AwarenessChange, origin: unknown) => {
        changes.push([change, origin]);
      });
      applyAwarenessUpdate(
        awareness,
        encodeAwarenessEntries([{ clientId: 11, clock: 2, json: JSON.stringify(ADA) }]),
        MIRROR_ORIGIN,
      );
      applyAwarenessUpdate(
        awareness,
        encodeAwarenessEntries([{ clientId: 11, clock: 2, json: JSON.stringify(GRACE) }]),
        MIRROR_ORIGIN,
      );

      expect(awareness.getStates().get(11)).toEqual(ADA);

      applyAwarenessUpdate(
        awareness,
        encodeAwarenessEntries([{ clientId: 11, clock: 3, json: REMOVED_AWARENESS_JSON }]),
        MIRROR_ORIGIN,
      );

      expect(awareness.getStates().has(11)).toBe(false);
      expect(awareness.meta.get(11)?.clock).toBe(3);
      expect(changes).toEqual([
        [{ added: [11], updated: [], removed: [] }, MIRROR_ORIGIN],
        [{ added: [], updated: [], removed: [11] }, MIRROR_ORIGIN],
      ]);
    }),
  );

  it("hashes with 32-bit FNV-1a", () => {
    expect(fnv32("")).toBe(0x81_1c_9d_c5);
    expect(fnv32("a")).toBe(0xe4_0c_29_2c);
    expect(fnv32("foobar")).toBe(0xbf_9c_f9_68);
  });

  it("derives a stable unsigned client id per source room, source client and target room", () => {
    const base = { sourceRoom: "story/s1/v/a@1", sourceClientId: 23, targetRoom: "story/s1/v/b@1" };
    const ids = [
      mirrorClientId(base),
      mirrorClientId({ ...base, sourceRoom: "story/s1/v/c@1" }),
      mirrorClientId({ ...base, sourceClientId: 24 }),
      mirrorClientId({ ...base, targetRoom: "story/s1/v/c@1" }),
      mirrorClientId({
        sourceRoom: "story/s1/v/a@12",
        sourceClientId: 3,
        targetRoom: base.targetRoom,
      }),
      agentClientId({ streamId: "st1", targetRoom: base.targetRoom }),
      agentClientId({ streamId: "st2", targetRoom: base.targetRoom }),
      agentClientId({ streamId: "st1", targetRoom: base.sourceRoom }),
    ];

    expect(mirrorClientId(base)).toBe(ids[0]);
    expect(Array.dedupe(ids)).toHaveLength(ids.length);
    expect(Array.every(ids, (id) => Number.isInteger(id) && id >= 0 && id < 2 ** 32)).toBe(true);
  });
});
