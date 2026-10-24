import type { VideoProgress } from "#assets/videoReadiness";
import type { DmAgentVideoWaitPayload, ScheduleDmAgentVideoWaitOptions } from "./videoWaitTypes.ts";
import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { Array, Duration, Effect, Layer, Option, Ref } from "effect";
import { beforeEach, vi } from "vitest";
import { VIDEO_WAIT_MAX_ATTEMPTS, videoReadyAbout } from "#circleAgent/videoWaitTypes";
import { MemoryFeatureGateOverride } from "#memory/flag";
import { failTriggeredDmAgentTurn, runTriggeredDmAgentTurn } from "./turn.ts";
import { failDmAgentVideoWait, runDmAgentVideoWait } from "./videoWait.ts";
import {
  DmAgentVideoWaitScheduling,
  dmAgentVideoReadySourceKey,
  dmAgentVideoWaitKey,
} from "./videoWaitTypes.ts";

vi.mock("./turn.ts", () => ({
  runTriggeredDmAgentTurn: vi.fn(),
  failTriggeredDmAgentTurn: vi.fn(),
}));

type WaitJob = (
  payload: DmAgentVideoWaitPayload,
) => Effect.Effect<void, unknown, PrismaService | DmAgentVideoWaitScheduling>;

const runWait = runDmAgentVideoWait as unknown as WaitJob;

const startTurn = vi.mocked(runTriggeredDmAgentTurn);

const failTurn = vi.mocked(failTriggeredDmAgentTurn);

const READY = {
  status: "Ready",
  transcriptStatus: "Ready",
  staticRenditionStatus: "Ready",
} satisfies VideoProgress;

const PREPARING = {
  status: "Preparing",
  transcriptStatus: "Pending",
  staticRenditionStatus: "Pending",
} satisfies VideoProgress;

const PAYLOAD = { turnId: "dm-turn-1", assetId: "asset-video", attempt: 3 };

const WAITING_TURN = {
  organizationId: "org-1",
  sourceMessageId: "dm-source",
  fromMemberId: "member-ada",
  toMemberId: "member-bo",
};

interface FixtureOptions {
  readonly progress: VideoProgress | null;
  readonly turnStatus?: "pending" | "acting" | "completed" | null;
  readonly activeMembers?: ReadonlyArray<{ readonly organizationId: string }>;
}

const fixture = Effect.fn("test.dmVideoWaitFixture")(function* ({
  progress,
  turnStatus = "completed",
  activeMembers = [{ organizationId: "org-1" }, { organizationId: "org-1" }],
}: FixtureOptions) {
  const waits = yield* Ref.make(Array.empty<ScheduleDmAgentVideoWaitOptions>());

  const layer = Layer.mergeAll(
    Layer.succeed(PrismaService, {
      videoAsset: { findUnique: () => Effect.succeed(progress) },
      fileUpload: { findUnique: () => Effect.succeed({ fileName: "demo.mp4" }) },
      member: { findMany: () => Effect.succeed(activeMembers) },
      dmAgentTurn: {
        findUnique: () =>
          Effect.succeed(turnStatus === null ? null : { ...WAITING_TURN, status: turnStatus }),
      },
    } as never),
    Layer.succeed(DmAgentVideoWaitScheduling, {
      scheduleVideoWait: (options) => Ref.update(waits, Array.append(options)),
    }),
  );

  return { layer, waits };
});

const run = (
  payload: DmAgentVideoWaitPayload,
  layer: Layer.Layer<PrismaService | DmAgentVideoWaitScheduling>,
) => runWait(payload).pipe(Effect.provide(layer), Effect.locally(MemoryFeatureGateOverride, true));

const READY_ABOUT = videoReadyAbout({ title: Option.some("demo.mp4"), assetId: PAYLOAD.assetId });

describe("runDmAgentVideoWait", () => {
  beforeEach(() => {
    startTurn.mockReset();
    startTurn.mockReturnValue(Effect.succeed("answer") as never);
    failTurn.mockReset();
    failTurn.mockReturnValue(Effect.void as never);
  });

  it.effect("checks a still processing video again in about thirty seconds", () =>
    Effect.gen(function* () {
      const test = yield* fixture({ progress: PREPARING });

      yield* run(PAYLOAD, test.layer);

      const waits = yield* Ref.get(test.waits);

      expect(Array.map(waits, ({ payload }) => payload)).toStrictEqual([
        { ...PAYLOAD, attempt: 4 },
      ]);
      expect(Duration.toMillis(waits[0]?.delay ?? Duration.zero)).toBeGreaterThanOrEqual(24_000);
      expect(Duration.toMillis(waits[0]?.delay ?? Duration.zero)).toBeLessThanOrEqual(36_000);
      expect(startTurn).not.toHaveBeenCalled();
    }),
  );

  it.effect("waits for the original DM turn to finish before coming back", () =>
    Effect.gen(function* () {
      const test = yield* fixture({ progress: READY, turnStatus: "acting" });

      yield* run(PAYLOAD, test.layer);

      expect(Array.map(yield* Ref.get(test.waits), ({ payload }) => payload)).toStrictEqual([
        { ...PAYLOAD, attempt: 4 },
      ]);
      expect(startTurn).not.toHaveBeenCalled();
    }),
  );

  it.effect("gives up after sixty checks without starting a turn", () =>
    Effect.gen(function* () {
      const test = yield* fixture({ progress: PREPARING });

      yield* run({ ...PAYLOAD, attempt: VIDEO_WAIT_MAX_ATTEMPTS }, test.layer);

      expect(VIDEO_WAIT_MAX_ATTEMPTS).toBe(60);
      expect(yield* Ref.get(test.waits)).toStrictEqual([]);
      expect(startTurn).not.toHaveBeenCalled();
    }),
  );

  it.effect("starts one DM turn on the original request once the video is ready", () =>
    Effect.gen(function* () {
      const test = yield* fixture({ progress: READY });

      yield* run(PAYLOAD, test.layer);

      expect(startTurn.mock.calls).toStrictEqual([
        [
          {
            sourceKey: "dm-agent-video:dm-turn-1:asset-video",
            messageId: WAITING_TURN.sourceMessageId,
            comeBack: Option.some(READY_ABOUT),
          },
        ],
      ]);
      expect(yield* Ref.get(test.waits)).toStrictEqual([]);
    }),
  );

  it.effect("also comes back when processing failed, so the agent can say so", () =>
    Effect.gen(function* () {
      const test = yield* fixture({ progress: { ...PREPARING, status: "Errored" } });

      yield* run(PAYLOAD, test.layer);

      expect(startTurn).toHaveBeenCalledTimes(1);
    }),
  );

  it.effect("starts no turn when one of the pair is no longer active", () =>
    Effect.gen(function* () {
      const test = yield* fixture({
        progress: READY,
        activeMembers: [{ organizationId: "org-1" }],
      });

      yield* run(PAYLOAD, test.layer);

      expect(startTurn).not.toHaveBeenCalled();
      expect(yield* Ref.get(test.waits)).toStrictEqual([]);
    }),
  );

  it.effect("starts no turn when the pair now belongs to another workspace", () =>
    Effect.gen(function* () {
      const test = yield* fixture({
        progress: READY,
        activeMembers: [{ organizationId: "org-2" }, { organizationId: "org-2" }],
      });

      yield* run(PAYLOAD, test.layer);

      expect(startTurn).not.toHaveBeenCalled();
    }),
  );

  it.effect("stops quietly when the waiting turn is gone", () =>
    Effect.gen(function* () {
      const test = yield* fixture({ progress: READY, turnStatus: null });

      yield* run(PAYLOAD, test.layer);

      expect(startTurn).not.toHaveBeenCalled();
      expect(yield* Ref.get(test.waits)).toStrictEqual([]);
    }),
  );

  it.effect("keys a redelivered hop to the same come back turn for one video", () =>
    Effect.gen(function* () {
      const test = yield* fixture({ progress: READY });

      yield* run(PAYLOAD, test.layer);
      yield* run(PAYLOAD, test.layer);
      yield* run({ ...PAYLOAD, assetId: "asset-other" }, test.layer);

      const keys = Array.map(startTurn.mock.calls, ([trigger]) => trigger.sourceKey);

      expect(keys).toStrictEqual([
        "dm-agent-video:dm-turn-1:asset-video",
        "dm-agent-video:dm-turn-1:asset-video",
        "dm-agent-video:dm-turn-1:asset-other",
      ]);
    }),
  );
});

describe("dmAgentVideoWaitKey", () => {
  it("dedupes the first wait per turn and video and gives each later hop its own key", () => {
    expect(dmAgentVideoWaitKey({ ...PAYLOAD, attempt: 1 })).toBe("dm-turn-1-asset-video");
    expect(dmAgentVideoWaitKey({ ...PAYLOAD, attempt: 2 })).toBe("dm-turn-1-asset-video-2");
    expect(dmAgentVideoReadySourceKey(PAYLOAD)).toBe("dm-agent-video:dm-turn-1:asset-video");
  });
});

describe("failDmAgentVideoWait", () => {
  it.effect("fails the come back turn for that video", () =>
    Effect.gen(function* () {
      failTurn.mockReset();
      failTurn.mockReturnValue(Effect.void as never);

      yield* failDmAgentVideoWait(PAYLOAD) as Effect.Effect<void>;

      expect(failTurn.mock.calls).toStrictEqual([["dm-agent-video:dm-turn-1:asset-video"]]);
    }),
  );
});
