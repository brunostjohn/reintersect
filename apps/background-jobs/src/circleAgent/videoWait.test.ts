import type { VideoProgress } from "#assets/videoReadiness";
import type { ScheduleCircleAgentCheckBackOptions } from "./checkBackTypes";
import type {
  CircleAgentVideoWaitPayload,
  ScheduleCircleAgentVideoWaitOptions,
} from "./videoWaitTypes";
import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { Array, Duration, Effect, Layer, Option, Ref, TestClock } from "effect";
import { CircleAgentCheckBackScheduling } from "./checkBackTypes";
import { runCircleAgentVideoWait } from "./videoWait";
import { VIDEO_WAIT_MAX_ATTEMPTS, videoReadyAbout } from "./videoWaitTypes";

const NOW = Date.parse("2026-10-22T16:00:00.000Z");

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

const PAYLOAD = {
  assetId: "asset-video",
  organizationId: "org-1",
  postId: "post-1",
  threadRootId: "reply-root",
  requestedByMemberId: "member-1",
  turnId: "turn-1",
  attempt: 3,
} satisfies CircleAgentVideoWaitPayload;

interface FixtureOptions {
  readonly progress: VideoProgress | null;
  readonly agentReplyId?: string | null;
  readonly turnStatus?: "pending" | "acting" | "completed";
  readonly existingCheckBack?: boolean;
  readonly fileName?: string | null;
}

const fixture = Effect.fn("test.videoWaitJobFixture")(function* ({
  progress,
  agentReplyId = "reply-agent",
  turnStatus = "completed",
  existingCheckBack = false,
  fileName = "Demo <walkthrough>.mp4",
}: FixtureOptions) {
  const waits = yield* Ref.make(Array.empty<ScheduleCircleAgentVideoWaitOptions>());
  const checkBacks = yield* Ref.make(Array.empty<ScheduleCircleAgentCheckBackOptions>());
  const created = yield* Ref.make(Array.empty<unknown>());
  const pendingLookups = yield* Ref.make(Array.empty<unknown>());

  const layer = Layer.mergeAll(
    Layer.succeed(PrismaService, {
      videoAsset: { findUnique: () => Effect.succeed(progress) },
      fileUpload: {
        findUnique: () => Effect.succeed(fileName === null ? null : { fileName }),
      },
      circleAgentTurn: {
        findUnique: () =>
          Effect.succeed(agentReplyId === null ? null : { status: turnStatus, agentReplyId }),
      },
      circleAgentCheckBack: {
        findFirst: ({ where }: { readonly where: unknown }) =>
          Ref.update(pendingLookups, Array.append(where)).pipe(
            Effect.as(existingCheckBack ? { id: "check-back-0" } : null),
          ),
        create: ({ data }: { readonly data: unknown }) =>
          Ref.update(created, Array.append(data)).pipe(Effect.as({ id: "check-back-1" })),
        updateMany: () => Effect.succeed({ count: 0 }),
      },
    } as never),
    Layer.succeed(CircleAgentCheckBackScheduling, {
      scheduleCheckBack: (options) => Ref.update(checkBacks, Array.append(options)),
      scheduleCheckBackAfterBusyThread: () => Effect.die("a busy thread retry is not expected"),
      scheduleVideoWait: (options) => Ref.update(waits, Array.append(options)),
    }),
  );

  return { layer, waits, checkBacks, created, pendingLookups };
});

describe("runCircleAgentVideoWait", () => {
  it.effect(
    "checks a still processing video again in about thirty seconds as the next attempt",
    () =>
      Effect.gen(function* () {
        const test = yield* fixture({ progress: PREPARING });

        yield* runCircleAgentVideoWait(PAYLOAD).pipe(Effect.provide(test.layer));

        const waits = yield* Ref.get(test.waits);

        expect(Array.map(waits, ({ payload }) => payload)).toStrictEqual([
          { ...PAYLOAD, attempt: 4 },
        ]);
        expect(Duration.toMillis(waits[0]?.delay ?? Duration.zero)).toBeGreaterThanOrEqual(24_000);
        expect(Duration.toMillis(waits[0]?.delay ?? Duration.zero)).toBeLessThanOrEqual(36_000);
        expect(yield* Ref.get(test.created)).toStrictEqual([]);
      }),
  );

  it.effect("keeps waiting while the processing record does not exist yet", () =>
    Effect.gen(function* () {
      const test = yield* fixture({ progress: null });

      yield* runCircleAgentVideoWait(PAYLOAD).pipe(Effect.provide(test.layer));

      expect(yield* Ref.get(test.waits)).toHaveLength(1);
    }),
  );

  it.effect("gives up after thirty minutes of checks without scheduling a check back", () =>
    Effect.gen(function* () {
      const test = yield* fixture({ progress: PREPARING });

      yield* runCircleAgentVideoWait({ ...PAYLOAD, attempt: VIDEO_WAIT_MAX_ATTEMPTS }).pipe(
        Effect.provide(test.layer),
      );

      expect(VIDEO_WAIT_MAX_ATTEMPTS).toBe(60);
      expect(yield* Ref.get(test.waits)).toStrictEqual([]);
      expect(yield* Ref.get(test.created)).toStrictEqual([]);
      expect(yield* Ref.get(test.checkBacks)).toStrictEqual([]);
    }),
  );

  it.effect("starts a check back on the same thread, due now, once the video is ready", () =>
    Effect.gen(function* () {
      yield* TestClock.setTime(NOW);

      const test = yield* fixture({ progress: READY });

      yield* runCircleAgentVideoWait(PAYLOAD).pipe(Effect.provide(test.layer));

      expect(yield* Ref.get(test.created)).toStrictEqual([
        {
          organizationId: PAYLOAD.organizationId,
          postId: PAYLOAD.postId,
          threadRootId: PAYLOAD.threadRootId,
          requestedByMemberId: PAYLOAD.requestedByMemberId,
          promiseReplyId: "reply-agent",
          about: videoReadyAbout({
            title: Option.some("Demo &lt;walkthrough&gt;.mp4"),
            assetId: PAYLOAD.assetId,
          }),
          dueAt: new Date(NOW),
          createdAt: new Date(NOW),
        },
      ]);

      const checkBacks = yield* Ref.get(test.checkBacks);

      expect(Array.map(checkBacks, ({ checkBackId }) => checkBackId)).toStrictEqual([
        "check-back-1",
      ]);
      expect(Duration.toMillis(checkBacks[0]?.delay ?? Duration.infinity)).toBe(0);
      expect(yield* Ref.get(test.waits)).toStrictEqual([]);
    }),
  );

  it.effect("also comes back when processing failed, so the agent can say so", () =>
    Effect.gen(function* () {
      const test = yield* fixture({ progress: { ...PREPARING, status: "Errored" } });

      yield* runCircleAgentVideoWait(PAYLOAD).pipe(Effect.provide(test.layer));

      expect(yield* Ref.get(test.created)).toHaveLength(1);
      expect(yield* Ref.get(test.checkBacks)).toHaveLength(1);
    }),
  );

  it.effect("waits for the turn to finish its reply before coming back", () =>
    Effect.gen(function* () {
      const test = yield* fixture({ progress: READY, turnStatus: "acting" });

      yield* runCircleAgentVideoWait(PAYLOAD).pipe(Effect.provide(test.layer));

      expect(Array.map(yield* Ref.get(test.waits), ({ payload }) => payload)).toStrictEqual([
        { ...PAYLOAD, attempt: 4 },
      ]);
      expect(yield* Ref.get(test.created)).toStrictEqual([]);
      expect(yield* Ref.get(test.checkBacks)).toStrictEqual([]);
    }),
  );

  it.effect("does not start a second pending check back for the same video and promise", () =>
    Effect.gen(function* () {
      const test = yield* fixture({ progress: READY, existingCheckBack: true });

      yield* runCircleAgentVideoWait(PAYLOAD).pipe(Effect.provide(test.layer));

      expect(yield* Ref.get(test.pendingLookups)).toStrictEqual([
        {
          promiseReplyId: "reply-agent",
          about: { contains: `(asset id ${PAYLOAD.assetId})` },
          status: "pending",
        },
      ]);
      expect(yield* Ref.get(test.created)).toStrictEqual([]);
      expect(yield* Ref.get(test.checkBacks)).toStrictEqual([]);
    }),
  );

  it.effect("calls it the video when the upload has no name", () =>
    Effect.gen(function* () {
      const test = yield* fixture({ progress: READY, fileName: "   " });

      yield* runCircleAgentVideoWait(PAYLOAD).pipe(Effect.provide(test.layer));

      expect(yield* Ref.get(test.created)).toMatchObject([
        { about: videoReadyAbout({ title: Option.none(), assetId: PAYLOAD.assetId }) },
      ]);
    }),
  );

  it.effect("stops quietly when the waiting turn is gone", () =>
    Effect.gen(function* () {
      const test = yield* fixture({ progress: READY, agentReplyId: null });

      yield* runCircleAgentVideoWait(PAYLOAD).pipe(Effect.provide(test.layer));

      expect(yield* Ref.get(test.created)).toStrictEqual([]);
      expect(Option.isNone(Array.head(yield* Ref.get(test.checkBacks)))).toBe(true);
      expect(yield* Ref.get(test.waits)).toStrictEqual([]);
    }),
  );
});
