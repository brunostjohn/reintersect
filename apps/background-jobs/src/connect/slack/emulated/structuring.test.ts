import { describe, expect, it } from "@effect/vitest";
import { Effect, Option } from "effect";
import { placeWindowKey } from "#circleChat/jobs/windows";
import { readQuietWindow } from "#lib/jobs/quietWindow";
import { BackgroundJobsTest } from "#testFixtures/backgroundJobs";
import {
  connectEmulatedChannel,
  drainConnect,
  EMULATED_FLOW_TIMEOUT,
  EmulatedStructuredChatConnectLayer,
  HOST_TEAM_ID,
  postFromSlack,
} from "./fixtures";

const placeJobs = Effect.flatMap(
  BackgroundJobsTest,
  ({ getScheduledJobs }) => getScheduledJobs,
).pipe(Effect.map((jobs) => jobs.filter(({ jobId }) => jobId === "structure-chat-place")));

describe("Connect 1:1 and circle chat structuring", () => {
  it.live(
    "advances the circle's place window for a mirrored Slack message",
    () =>
      Effect.gen(function* () {
        yield* connectEmulatedChannel;
        yield* postFromSlack({ as: "ada", text: "Can we ship the pricing page?" });
        yield* drainConnect;

        const window = yield* readQuietWindow(placeWindowKey(HOST_TEAM_ID));

        expect(Option.isSome(window)).toBe(true);
        expect(yield* placeJobs).toEqual([
          expect.objectContaining({
            idempotencyKey: `${HOST_TEAM_ID}-${Option.getOrThrow(window).deadlineAt}`,
            payload: {
              teamId: HOST_TEAM_ID,
              deadlineAt: Option.getOrThrow(window).deadlineAt,
              restartKey: null,
              more: 0,
              wait: 0,
            },
          }),
        ]);
      }).pipe(Effect.provide(EmulatedStructuredChatConnectLayer)),
    EMULATED_FLOW_TIMEOUT,
  );
});
