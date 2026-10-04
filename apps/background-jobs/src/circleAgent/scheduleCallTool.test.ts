import { describe, expect, it } from "@effect/vitest";
import {
  ALL_HANDS_TEAM_ID,
  BRUNO_MEMBER_ID,
  createAllDbsLayer,
  REINTERSECT_ORG_ID,
} from "@reintersect/zero/test";
import { Effect, Option, TestClock } from "effect";
import { makeScheduleCallTool, SCHEDULE_CALL_TOOL_NAME } from "./scheduleCallTool";

const CALL_OPTIONS = { toolCallId: "call", messages: [], context: {} };

const NOW = Date.parse("2026-10-01T09:00:00.000Z");

const stagedTitle = (connectedCircle: boolean) =>
  Effect.gen(function* () {
    yield* TestClock.setTime(NOW);

    const schedule = yield* makeScheduleCallTool({
      member: { memberId: BRUNO_MEMBER_ID, orgId: REINTERSECT_ORG_ID },
      circleId: ALL_HANDS_TEAM_ID,
      timeZone: "UTC",
      writtenTexts: [],
      relationships: false,
      connectedCircle,
    });

    yield* Effect.promise(() =>
      Promise.resolve(
        schedule.tools[SCHEDULE_CALL_TOOL_NAME]?.execute?.(
          { startsAt: "2026-10-10T15:00", title: "Walk-away at 18% off list" },
          CALL_OPTIONS,
        ),
      ),
    );

    return Option.map(yield* schedule.staged, ({ title }) => title);
  });

describe("makeScheduleCallTool", () => {
  it.effect(
    "keeps the title the agent chose outside a connected circle",
    () =>
      Effect.gen(function* () {
        expect(yield* stagedTitle(false)).toStrictEqual(Option.some("Walk-away at 18% off list"));
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 60_000 },
  );

  it.effect(
    "leaves the call under the conversation's title in a connected circle",
    () =>
      Effect.gen(function* () {
        expect(yield* stagedTitle(true)).toStrictEqual(Option.some(null));
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 60_000 },
  );
});
