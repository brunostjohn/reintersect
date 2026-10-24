import type { VideoProgress } from "#assets/videoReadiness";
import type { ScheduleDmAgentVideoWaitOptions } from "#dmExtras/agent/videoWaitTypes";
import type { ScheduleCircleAgentVideoWaitOptions } from "./videoWaitTypes";
import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { Array, Effect, Fiber, JSONSchema, Layer, Option, Ref, TestClock } from "effect";
import { Audience } from "#ai/tools/audience";
import { AssetViewContext } from "#ai/tools/viewAsset";
import { DmAgentVideoWaitTurn } from "#dmExtras/agent/videoWaitTypes";
import { AddJobError } from "#exports/errors/index";
import { ASSET_CALLER, accessibleAssetLayer } from "#testFixtures/accessibleAsset";
import { CircleAgentCheckBackScheduling } from "./checkBackTypes";
import { READ_TOOL_NAMES, TIMED_TOOL_NAMES } from "./toolkitTools";
import { CircleAgentToolPlace } from "./toolkitTypes";
import {
  CircleWaitForVideo,
  CircleWaitForVideoLive,
  COMING_BACK_NOTE,
  circleVideoWaitTurn,
  DM_COMING_BACK_NOTE,
  NOT_COMING_BACK_NOTE,
} from "./videoWaitTool";
import { CircleAgentVideoWaitTurn, VIDEO_WAIT_RECHECK_DELAY } from "./videoWaitTypes";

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

const VIDEO = {
  id: "asset-video",
  fileName: "demo.mp4",
  mimeType: "video/mp4",
  fileSize: 3,
  memberId: ASSET_CALLER.memberId,
  videoAsset: {
    status: "Ready" as const,
    playbackId: "playback-1",
    durationMs: 90_000,
    transcriptStatus: "Ready" as const,
    staticRenditionStatus: "Ready" as const,
  },
};

const WAIT_TURN = {
  turnId: "turn-1",
  organizationId: ASSET_CALLER.orgId,
  postId: "post-1",
  threadRootId: "reply-root",
  requestedByMemberId: ASSET_CALLER.memberId,
};

interface FixtureOptions {
  readonly rows: ReadonlyArray<VideoProgress>;
  readonly schedulingFails?: boolean;
}

const fixture = Effect.fn("test.videoWaitFixture")(function* ({
  rows,
  schedulingFails = false,
}: FixtureOptions) {
  const scheduled = yield* Ref.make(Array.empty<ScheduleCircleAgentVideoWaitOptions>());
  const directScheduled = yield* Ref.make(Array.empty<ScheduleDmAgentVideoWaitOptions>());

  const reads: Array<string> = [];
  const test = accessibleAssetLayer({ files: [VIDEO] });
  const prisma = Layer.effect(
    PrismaService,
    Effect.map(
      PrismaService,
      (db) =>
        ({
          ...db,
          videoAsset: {
            findUnique: ({ where }: { readonly where: { readonly fileUploadId: string } }) =>
              Effect.sync(() => {
                reads.push(where.fileUploadId);

                return rows[Math.min(reads.length, rows.length) - 1] ?? null;
              }),
          },
        }) as never,
    ),
  ).pipe(Layer.provide(test.layer));
  const scheduling = Layer.succeed(CircleAgentCheckBackScheduling, {
    scheduleCheckBack: () => Effect.die("a check back is not expected"),
    scheduleCheckBackAfterBusyThread: () => Effect.die("a check back retry is not expected"),
    scheduleVideoWait: (options) =>
      schedulingFails
        ? Effect.fail(
            new AddJobError({ jobId: "circle-agent-video-wait", originalError: Option.none() }),
          )
        : Ref.update(scheduled, Array.append(options)),
  });

  const directTurn = Option.some({
    turnId: "dm-turn-1",
    scheduling: {
      scheduleVideoWait: (options: ScheduleDmAgentVideoWaitOptions) =>
        schedulingFails
          ? Effect.fail(
              new AddJobError({ jobId: "dm-agent-video-wait", originalError: Option.none() }),
            )
          : Ref.update(directScheduled, Array.append(options)),
    },
  });

  return {
    layer: Layer.mergeAll(
      test.layer,
      prisma,
      scheduling,
      Layer.succeed(AssetViewContext, { codingEnabled: false, inputModalities: ["text"] }),
    ),
    scheduled,
    directScheduled,
    directTurn,
  };
});

describe("CircleWaitForVideo", () => {
  it.effect("comes back later when a prompted turn's video is still processing", () =>
    Effect.gen(function* () {
      const test = yield* fixture({ rows: [PREPARING] });

      const fiber = yield* Effect.fork(
        CircleWaitForVideoLive({ assetId: VIDEO.id }).pipe(
          Effect.provideService(CircleAgentVideoWaitTurn, Option.some(WAIT_TURN)),
          Effect.provide(test.layer),
        ),
      );

      yield* TestClock.adjust("5 minutes");

      const result = yield* Fiber.join(fiber);

      expect(result).toMatchObject({
        status: "still_processing",
        assetId: VIDEO.id,
        note: COMING_BACK_NOTE,
      });
      expect("waitedSeconds" in result && result.waitedSeconds).toBeGreaterThanOrEqual(60);
      expect("waitedSeconds" in result && result.waitedSeconds).toBeLessThan(65);
      expect(yield* Ref.get(test.scheduled)).toStrictEqual([
        {
          payload: { ...WAIT_TURN, assetId: VIDEO.id, attempt: 1 },
          delay: VIDEO_WAIT_RECHECK_DELAY,
        },
      ]);
    }),
  );

  it.effect("never schedules a continuation for an unprompted turn", () =>
    Effect.gen(function* () {
      const test = yield* fixture({ rows: [PREPARING] });

      const fiber = yield* Effect.fork(
        CircleWaitForVideoLive({ assetId: VIDEO.id }).pipe(Effect.provide(test.layer)),
      );

      yield* TestClock.adjust("5 minutes");

      const result = yield* Fiber.join(fiber);

      expect(result).toMatchObject({ status: "still_processing", note: NOT_COMING_BACK_NOTE });
      expect(yield* Ref.get(test.scheduled)).toStrictEqual([]);
    }),
  );

  it.effect("holds a circle turn to sixty seconds even when asked to wait longer", () =>
    Effect.gen(function* () {
      const test = yield* fixture({ rows: [PREPARING] });

      const fiber = yield* Effect.fork(
        CircleWaitForVideoLive({ assetId: VIDEO.id, maxWaitSeconds: 600 }).pipe(
          Effect.provide(test.layer),
        ),
      );

      yield* TestClock.adjust("15 minutes");

      const result = yield* Fiber.join(fiber);

      expect("waitedSeconds" in result && result.waitedSeconds).toBeLessThan(65);
    }),
  );

  it.effect("says it won't come back when the continuation can't be scheduled", () =>
    Effect.gen(function* () {
      const test = yield* fixture({ rows: [PREPARING], schedulingFails: true });

      const fiber = yield* Effect.fork(
        CircleWaitForVideoLive({ assetId: VIDEO.id }).pipe(
          Effect.provideService(CircleAgentVideoWaitTurn, Option.some(WAIT_TURN)),
          Effect.provide(test.layer),
        ),
      );

      yield* TestClock.adjust("5 minutes");

      const result = yield* Fiber.join(fiber);

      expect(result).toMatchObject({ status: "still_processing", note: NOT_COMING_BACK_NOTE });
    }),
  );

  it.effect("schedules nothing once the video is ready", () =>
    Effect.gen(function* () {
      const test = yield* fixture({ rows: [READY] });

      const result = yield* CircleWaitForVideoLive({ assetId: VIDEO.id }).pipe(
        Effect.provideService(CircleAgentVideoWaitTurn, Option.some(WAIT_TURN)),
        Effect.provide(test.layer),
      );

      expect(result).toMatchObject({
        assetId: VIDEO.id,
        mediaCategory: "video",
        delivery: "text",
        video: { status: "ready" },
      });
      expect(yield* Ref.get(test.scheduled)).toStrictEqual([]);
    }),
  );

  it.effect("comes back in a direct conversation when a DM turn's video is still processing", () =>
    Effect.gen(function* () {
      const test = yield* fixture({ rows: [PREPARING] });

      const fiber = yield* Effect.fork(
        CircleWaitForVideoLive({ assetId: VIDEO.id }).pipe(
          Effect.provideService(DmAgentVideoWaitTurn, test.directTurn),
          Effect.provide(test.layer),
        ),
      );

      yield* TestClock.adjust("5 minutes");

      const result = yield* Fiber.join(fiber);

      expect(result).toMatchObject({
        status: "still_processing",
        assetId: VIDEO.id,
        note: DM_COMING_BACK_NOTE,
      });
      expect(DM_COMING_BACK_NOTE).toContain("conversation");
      expect(DM_COMING_BACK_NOTE).not.toContain("thread");
      expect(yield* Ref.get(test.directScheduled)).toStrictEqual([
        {
          payload: { turnId: "dm-turn-1", assetId: VIDEO.id, attempt: 1 },
          delay: VIDEO_WAIT_RECHECK_DELAY,
        },
      ]);
      expect(yield* Ref.get(test.scheduled)).toStrictEqual([]);
    }),
  );

  it.effect("says a DM turn won't come back when its continuation can't be scheduled", () =>
    Effect.gen(function* () {
      const test = yield* fixture({ rows: [PREPARING], schedulingFails: true });

      const fiber = yield* Effect.fork(
        CircleWaitForVideoLive({ assetId: VIDEO.id }).pipe(
          Effect.provideService(DmAgentVideoWaitTurn, test.directTurn),
          Effect.provide(test.layer),
        ),
      );

      yield* TestClock.adjust("5 minutes");

      const result = yield* Fiber.join(fiber);

      expect(result).toMatchObject({ status: "still_processing", note: NOT_COMING_BACK_NOTE });
    }),
  );

  it.effect("schedules no DM come back once the video is ready", () =>
    Effect.gen(function* () {
      const test = yield* fixture({ rows: [READY] });

      const result = yield* CircleWaitForVideoLive({ assetId: VIDEO.id }).pipe(
        Effect.provideService(DmAgentVideoWaitTurn, test.directTurn),
        Effect.provide(test.layer),
      );

      expect(result).toMatchObject({ assetId: VIDEO.id, video: { status: "ready" } });
      expect(yield* Ref.get(test.directScheduled)).toStrictEqual([]);
    }),
  );

  it("offers circle and direct turns at most sixty seconds and documents the bound", () => {
    const schema = JSONSchema.make(CircleWaitForVideo.parametersSchema) as unknown as {
      readonly properties: Record<string, { readonly description?: string }>;
    };

    expect(JSON.stringify(schema.properties.maxWaitSeconds)).toContain('"maximum":60');
    expect(schema.properties.maxWaitSeconds?.description).toContain("from 1 to 60");
    expect(schema.properties.assetId?.description).toBeDefined();
  });

  it("is offered with the reads but exempt from the twenty second read timeout", () => {
    expect(READ_TOOL_NAMES).toContain(CircleWaitForVideo.name);
    expect(TIMED_TOOL_NAMES).not.toContain(CircleWaitForVideo.name);
    expect(TIMED_TOOL_NAMES).toContain("ViewAsset");
  });
});

describe("circleVideoWaitTurn", () => {
  const place = (mode: "explicit" | "implicit" | "checkBack" | "proactive" | "watch") =>
    CircleAgentToolPlace.Circle({
      audience: Audience.Circle({
        circleId: "circle-1",
        allowedCircleIds: ["circle-1"],
        sourcePostId: "post-1",
        sourceReplyId: Option.none(),
      }),
      mode,
      agentReply: { replyId: "reply-agent", threadRootId: null },
      notepad: {
        turnId: "turn-1",
        organizationId: "org-1",
        circleId: "circle-1",
        visibility: "public",
        external: false,
        connected: false,
        audienceAllPublic: true,
        trigger: mode,
        asker: Option.none(),
        timeZone: null,
        postId: Option.some("post-1"),
      },
      connectionActor: { memberId: "member-1", orgId: "org-1" },
    });

  it.each(["explicit", "implicit", "checkBack"] as const)(
    "keeps the requester of a %s turn, rooting a new thread at the agent's reply",
    (mode) => {
      expect(
        circleVideoWaitTurn({ turnId: "turn-1", currentUser: ASSET_CALLER, place: place(mode) }),
      ).toStrictEqual(
        Option.some({
          turnId: "turn-1",
          organizationId: ASSET_CALLER.orgId,
          postId: "post-1",
          threadRootId: "reply-agent",
          requestedByMemberId: ASSET_CALLER.memberId,
        }),
      );
    },
  );

  it.each(["proactive", "watch"] as const)(
    "has no requester to come back to on a %s turn",
    (mode) => {
      expect(
        circleVideoWaitTurn({ turnId: "turn-1", currentUser: ASSET_CALLER, place: place(mode) }),
      ).toStrictEqual(Option.none());
    },
  );
});
