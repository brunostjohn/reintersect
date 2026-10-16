import type { InvocationUpdatePayload } from "#client/inputTypes";
import { describe, expect, it } from "@effect/vitest";
import {
  ReintersectAppInteractionExpiredError,
  ReintersectAppInteractionPendingError,
  ReintersectAppInvocationUpdateRateLimitedError,
} from "@reintersect/api/apps";
import { createReintersectApp, defineCommand } from "@reintersect/sdk/effect/app";
import {
  Array,
  Clock,
  ConfigProvider,
  Data,
  type Duration,
  Effect,
  Option,
  Ref,
  Runtime,
  Stream,
} from "effect";
import {
  HandlerClients,
  makeEffectHandlerClient,
  makeHandlerClient,
  respondWithSession,
} from "#app/handlerClient";
import { makeDeliveryDedupe } from "#app/lifecycle";
import { routeRequest } from "#app/router";
import { signDelivery } from "#app/webhookSignature";
import { whileClockRuns } from "#testing/clock";
import { envelope, SIGNING_SECRET } from "./deliveryApp";
import { INVOCATION } from "./invocationData";

interface UpdateCall {
  readonly at: number;
  readonly final: boolean;
  readonly notice: unknown;
}

type UpdateRejection =
  | ReintersectAppInvocationUpdateRateLimitedError
  | ReintersectAppInteractionPendingError
  | ReintersectAppInteractionExpiredError;

type Rejects = (input: InvocationUpdatePayload, calls: number) => Option.Option<UpdateRejection>;

const step = (notice: string) => ({ visibility: "public" as const, notice });

const stepAfter = (delay: Duration.DurationInput, notice: string) =>
  Stream.fromEffect(Effect.as(Effect.sleep(delay), step(notice)));

const rateLimited = new ReintersectAppInvocationUpdateRateLimitedError({
  message: "Slow down.",
  path: Data.tuple(),
  retryAfterMs: 400,
});

const notRecordedYet = new ReintersectAppInteractionPendingError({
  message: "The first answer isn't recorded yet.",
  path: Data.tuple(),
});

const interactionExpired = new ReintersectAppInteractionExpiredError({
  message: "The interaction expired.",
  path: Data.tuple(),
});

const sentNotices = (calls: ReadonlyArray<UpdateCall>) =>
  Array.map(calls, ({ final, notice }) => [notice, final]);

const gapsBetween = (calls: ReadonlyArray<UpdateCall>) =>
  Array.map(Array.zip(calls.slice(1), calls), ([later, earlier]) => later.at - earlier.at);

const signedRun = Effect.gen(function* () {
  const body = JSON.stringify(
    envelope("command.run", { command: "deploy", options: {}, ...INVOCATION }, undefined),
  );
  const timestamp = Math.floor((yield* Clock.currentTimeMillis) / 1000);
  const signature = yield* signDelivery({
    secret: SIGNING_SECRET,
    webhookId: "msg_progress",
    timestamp,
    body,
  });

  return {
    method: "POST",
    headers: new Headers({
      "webhook-id": "msg_progress",
      "webhook-timestamp": String(timestamp),
      "webhook-signature": signature,
    }),
    body: Effect.succeed(body),
  };
});

const streamedRun = (answers: Stream.Stream<ReturnType<typeof step>>, rejects: Rejects) =>
  Effect.gen(function* () {
    const dedupe = yield* makeDeliveryDedupe;
    const runtime = yield* Effect.runtime<never>();
    const calls = yield* Ref.make<ReadonlyArray<UpdateCall>>([]);
    const tasks = yield* Ref.make<ReadonlyArray<PromiseLike<unknown>>>([]);

    const app = createReintersectApp({ name: "Deploys" }).addCommand(
      defineCommand("deploy", { description: "Deploy the API" }, () => answers),
    );
    const clients = {
      promise: makeHandlerClient,
      effect: makeEffectHandlerClient,
      respond: respondWithSession,
      update: (_session: unknown, input: InvocationUpdatePayload) =>
        Effect.gen(function* () {
          const at = yield* Clock.currentTimeMillis;
          const entry = { at, final: input.final ?? false, notice: input.answer.notice };
          const before = yield* Ref.getAndUpdate(calls, Array.append(entry));

          yield* Option.match(rejects(input, before.length), {
            onNone: () => Effect.void,
            onSome: Effect.fail,
          });
          return { invocationId: "inv_1", final: input.final ?? false };
        }),
    };
    const response = yield* routeRequest(
      {
        app: app["~spec"],
        dedupe,
        waitUntil: (task) => Runtime.runSync(runtime)(Ref.update(tasks, Array.append(task))),
      },
      yield* signedRun,
    ).pipe(
      Effect.provideService(HandlerClients, clients),
      Effect.withConfigProvider(
        ConfigProvider.fromMap(new Map([["REINTERSECT_APP_SIGNING_SECRET", SIGNING_SECRET]])),
      ),
    );
    const pending = yield* Ref.get(tasks);

    yield* whileClockRuns(Effect.promise(() => Promise.all(pending)));
    return { status: response.status, calls: yield* Ref.get(calls) };
  });

describe("streamed answer updates", () => {
  it.effect("retries a rate-limited update after retryAfterMs", () =>
    Effect.gen(function* () {
      const { calls, status } = yield* streamedRun(
        Stream.make(step("Queued")).pipe(
          Stream.concat(stepAfter("100 millis", "Building")),
          Stream.concat(stepAfter("2 seconds", "Live")),
        ),
        (_input, index) => Option.liftPredicate(rateLimited, () => index === 0),
      );
      const [limited, retried] = calls;

      expect(status).toBe(200);
      expect(Array.map(calls, ({ final, notice }) => [notice, final])).toEqual([
        ["Building", false],
        ["Building", false],
        ["Live", true],
      ]);
      expect((retried?.at ?? 0) - (limited?.at ?? 0)).toBeGreaterThanOrEqual(400);
      expect((retried?.at ?? 0) - (limited?.at ?? 0)).toBeLessThanOrEqual(480);
    }),
  );

  it.effect("sends the final answer right after updates that stayed rate limited", () =>
    Effect.gen(function* () {
      const { calls } = yield* streamedRun(
        Stream.make(step("Queued")).pipe(
          Stream.concat(stepAfter("100 millis", "Building")),
          Stream.concat(stepAfter("700 millis", "Live")),
        ),
        (input) => Option.liftPredicate(rateLimited, () => input.final !== true),
      );
      const last = calls.at(-1);
      const limited = calls.slice(0, -1);

      expect(limited).toHaveLength(6);
      expect(Array.every(limited, ({ final }) => !final)).toBe(true);
      expect(last).toMatchObject({ final: true, notice: "Live" });
      expect((last?.at ?? 0) - (limited.at(-1)?.at ?? 0)).toBeLessThan(500);
    }),
  );

  it.effect(
    "retries an update sent before the first answer is recorded, then sends the newest value",
    () =>
      Effect.gen(function* () {
        const { calls } = yield* streamedRun(
          Stream.make(step("Queued")).pipe(
            Stream.concat(stepAfter("100 millis", "Building")),
            Stream.concat(stepAfter("1200 millis", "Deploying")),
            Stream.concat(stepAfter("200 millis", "Rolling")),
            Stream.concat(stepAfter("3 seconds", "Live")),
          ),
          (_input, index) => Option.liftPredicate(notRecordedYet, () => index < 3),
        );
        const [firstGap, secondGap, thirdGap] = gapsBetween(calls.slice(0, 4));

        expect(sentNotices(calls)).toEqual([
          ["Building", false],
          ["Building", false],
          ["Building", false],
          ["Building", false],
          ["Rolling", false],
          ["Live", true],
        ]);
        expect(firstGap).toBeGreaterThanOrEqual(160);
        expect(firstGap).toBeLessThanOrEqual(240);
        expect(secondGap).toBeGreaterThanOrEqual(320);
        expect(secondGap).toBeLessThanOrEqual(480);
        expect(thirdGap).toBeGreaterThanOrEqual(640);
        expect(thirdGap).toBeLessThanOrEqual(960);
      }),
  );

  it.effect("retries a final update sent before the first answer is recorded", () =>
    Effect.gen(function* () {
      const { calls } = yield* streamedRun(
        Stream.make(step("Queued")).pipe(Stream.concat(stepAfter("100 millis", "Live"))),
        (_input, index) => Option.liftPredicate(notRecordedYet, () => index < 2),
      );

      expect(sentNotices(calls)).toEqual([
        ["Live", true],
        ["Live", true],
        ["Live", true],
      ]);
    }),
  );

  it.effect("stops when a pending update turns into an expired interaction", () =>
    Effect.gen(function* () {
      const { calls } = yield* streamedRun(
        Stream.make(step("Queued")).pipe(
          Stream.concat(stepAfter("100 millis", "Building")),
          Stream.concat(stepAfter("2 seconds", "Live")),
        ),
        (_input, index) =>
          Option.some<UpdateRejection>(index < 2 ? notRecordedYet : interactionExpired),
      );

      expect(sentNotices(calls)).toEqual([
        ["Building", false],
        ["Building", false],
        ["Building", false],
      ]);
    }),
  );

  it.effect("stops after about 10 seconds when the first answer never lands", () =>
    Effect.gen(function* () {
      const { calls } = yield* streamedRun(
        Stream.make(step("Queued")).pipe(
          Stream.concat(stepAfter("100 millis", "Building")),
          Stream.concat(stepAfter("2 seconds", "Live")),
        ),
        () => Option.some(notRecordedYet),
      );
      const span = (calls.at(-1)?.at ?? 0) - (calls[0]?.at ?? 0);

      expect(Array.every(calls, ({ notice, final }) => notice === "Building" && !final)).toBe(true);
      expect(span).toBeGreaterThanOrEqual(10_000);
      expect(span).toBeLessThanOrEqual(12_400);
    }),
  );

  it.effect("stops the stream on an expired interaction without retrying", () =>
    Effect.gen(function* () {
      const { calls } = yield* streamedRun(
        Stream.make(step("Queued")).pipe(
          Stream.concat(stepAfter("100 millis", "Building")),
          Stream.concat(stepAfter("2 seconds", "Live")),
        ),
        () => Option.some(interactionExpired),
      );

      expect(sentNotices(calls)).toEqual([["Building", false]]);
    }),
  );
});
