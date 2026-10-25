import { describe, expect, it } from "@effect/vitest";
import { Effect, Fiber } from "effect";
import { makeTrackModes, modeFor, nextMode } from "#calls/live/trackMode";

const QUIET = { roomDevice: false, secondVoice: false };

describe("track modes", () => {
  it("hears the room on a room device or after a second voice", () => {
    expect(modeFor({ ...QUIET, roomDevice: true })).toBe("multi");
    expect(modeFor({ ...QUIET, secondVoice: true })).toBe("multi");
    expect(modeFor(QUIET)).toBe("single");
  });

  it("keeps a track multi once it flipped", () => {
    expect(nextMode("multi", QUIET)).toBe("multi");
    expect(nextMode("single", QUIET)).toBe("single");
  });

  it.effect("flips a personal track when the tap hears a second voice and never flips back", () =>
    Effect.gen(function* () {
      const modes = yield* makeTrackModes;

      yield* modes.register({ deviceIdentity: "member:fabia", roomDevice: false });

      const flipped = yield* Effect.fork(modes.becameMulti("member:fabia"));

      yield* modes.secondVoice("member:fabia");
      yield* Fiber.join(flipped);
      yield* modes.register({ deviceIdentity: "member:fabia", roomDevice: false });

      expect(yield* modes.isMulti("member:fabia")).toBe(true);
      expect(yield* modes.snapshot).toStrictEqual([
        { deviceIdentity: "member:fabia", mode: "multi" },
      ]);
    }),
  );

  it.effect("starts a room device multi and publishes only the tracks still running", () =>
    Effect.gen(function* () {
      const modes = yield* makeTrackModes;

      yield* modes.register({ deviceIdentity: "member:room", roomDevice: true });
      yield* modes.register({ deviceIdentity: "member:bruno", roomDevice: false });

      expect(yield* modes.snapshot).toStrictEqual([
        { deviceIdentity: "member:bruno", mode: "single" },
        { deviceIdentity: "member:room", mode: "multi" },
      ]);

      yield* modes.leave("member:room");

      expect(yield* modes.snapshot).toStrictEqual([
        { deviceIdentity: "member:bruno", mode: "single" },
      ]);
      expect(yield* modes.isMulti("member:room")).toBe(true);
    }),
  );

  it.effect("keeps a republished device on the wire until its last track leaves", () =>
    Effect.gen(function* () {
      const modes = yield* makeTrackModes;

      yield* modes.register({ deviceIdentity: "member:room", roomDevice: true });
      yield* modes.register({ deviceIdentity: "member:room", roomDevice: false });
      yield* modes.leave("member:room");

      expect(yield* modes.snapshot).toStrictEqual([
        { deviceIdentity: "member:room", mode: "multi" },
      ]);

      yield* modes.leave("member:room");
      yield* modes.leave("member:room");

      expect(yield* modes.snapshot).toStrictEqual([]);

      yield* modes.register({ deviceIdentity: "member:room", roomDevice: false });

      expect(yield* modes.snapshot).toStrictEqual([
        { deviceIdentity: "member:room", mode: "multi" },
      ]);
    }),
  );
});
