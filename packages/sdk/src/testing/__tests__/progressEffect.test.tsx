import { describe, expect, it } from "@effect/vitest";
import { Block, Text } from "@reintersect/sdk/components";
import {
  createReintersectApp,
  defineBlock,
  defineCommand,
  type InvocationAnswer,
} from "@reintersect/sdk/effect/app";
import { makeTestHost } from "@reintersect/sdk/effect/testing";
import { Array, type Duration, Effect, Schema, Stream } from "effect";

const DeployStatus = Schema.Literal("queued", "building", "deploying", "live");

type DeployStatus = typeof DeployStatus.Type;

const Deploy = defineBlock({
  type: "deploy",
  props: Schema.Struct({ service: Schema.String, status: DeployStatus }),
  state: Schema.Struct({}),
  initialState: {},
}).render((props) => (
  <Block summary={`${props.service} is ${props.status}`}>
    <Text>{props.status}</Text>
  </Block>
));

const step = (status: DeployStatus) => ({
  visibility: "public" as const,
  notice: `The deploy is ${status}`,
  block: Deploy.insert({ service: "api", status }),
});

const stepAfter = (delay: Duration.DurationInput, status: DeployStatus) =>
  Stream.fromEffect(Effect.as(Effect.sleep(delay), step(status)));

const deploys = (answers: Stream.Stream<InvocationAnswer>) =>
  createReintersectApp({ name: "Deploys" })
    .addBlock(Deploy)
    .addCommand(defineCommand("deploy", { description: "Deploy the API" }, () => answers));

const statusesOf = (answers: ReadonlyArray<{ readonly block?: { readonly props: object } }>) =>
  Array.map(answers, (answer) => Reflect.get(answer.block?.props ?? {}, "status"));

describe("streamed answers from Effect streams", () => {
  it.scoped("answers with a fast first element and finishes with final", () =>
    Effect.gen(function* () {
      const host = yield* makeTestHost(deploys(Stream.make(step("queued"), step("live"))));

      const outcome = yield* host.runCommand("deploy");
      yield* host.settle;
      const { answers, final } = yield* host.answersOf(outcome.interactionToken);

      expect(outcome).toMatchObject({ status: "answered", block: { props: { status: "queued" } } });
      expect(statusesOf(answers)).toEqual(["queued", "live"]);
      expect(final).toBe(true);
    }),
  );

  it.scoped("defers a first element slower than the answer budget", () =>
    Effect.gen(function* () {
      const host = yield* makeTestHost(
        deploys(stepAfter("5 seconds", "building").pipe(Stream.concat(Stream.make(step("live"))))),
      );

      const outcome = yield* host.runCommand("deploy");
      yield* host.settle;
      const [response] = yield* host.pushesOf("invocations.respond");
      const { answers, final } = yield* host.answersOf(outcome.interactionToken);

      expect(outcome).toMatchObject({ status: "deferred", visibility: "private" });
      expect(response?.answer.block?.props).toMatchObject({ status: "building" });
      expect(response?.streaming).toBe(true);
      expect(statusesOf(answers)).toEqual(["building", "live"]);
      expect(final).toBe(true);
    }),
  );

  it.scoped("closes a deferred stream that fails before its first element", () =>
    Effect.gen(function* () {
      const host = yield* makeTestHost(
        deploys(Stream.fromEffect(Effect.zipRight(Effect.sleep("5 seconds"), Effect.die("Gone")))),
      );

      const outcome = yield* host.runCommand("deploy");
      yield* host.settle;
      const [response] = yield* host.pushesOf("invocations.respond");
      const updates = yield* host.pushesOf("invocations.update");
      const failure = {
        visibility: "private",
        notice: { tone: "danger", text: "Couldn't finish this. Try again." },
      };

      expect(outcome).toMatchObject({ status: "deferred" });
      expect(response).toMatchObject({ streaming: true, answer: failure });
      expect(updates).toEqual([expect.objectContaining({ final: true, answer: failure })]);
    }),
  );

  it.scoped("coalesces on the test clock and keeps the latest value", () =>
    Effect.gen(function* () {
      const host = yield* makeTestHost(
        deploys(
          Stream.make(step("queued")).pipe(
            Stream.concat(stepAfter("100 millis", "building")),
            Stream.concat(Stream.make(step("deploying"))),
            Stream.concat(stepAfter("2 seconds", "live")),
          ),
        ),
      );

      const outcome = yield* host.runCommand("deploy");
      yield* host.settle;
      const updates = yield* host.pushesOf("invocations.update");
      const { answers } = yield* host.answersOf(outcome.interactionToken);

      expect(statusesOf(answers)).toEqual(["queued", "deploying", "live"]);
      expect(Array.map(updates, ({ final }) => final)).toEqual([false, true]);
    }),
  );

  it.scoped("dies with a progress mismatch and finishes with the failure notice", () =>
    Effect.gen(function* () {
      const host = yield* makeTestHost(
        deploys(Stream.make(step("queued"), { ...step("live"), visibility: "private" as const })),
      );

      const outcome = yield* host.runCommand("deploy");
      yield* host.settle;
      const { answers, final } = yield* host.answersOf(outcome.interactionToken);

      expect(answers.at(-1)).toEqual({
        visibility: "public",
        notice: { tone: "danger", text: "Couldn't finish this. Try again." },
      });
      expect(final).toBe(true);
    }),
  );

  it.scoped("finishes with the failure notice when the stream fails mid-way", () =>
    Effect.gen(function* () {
      const host = yield* makeTestHost(
        deploys(Stream.make(step("building")).pipe(Stream.concat(Stream.die("The runner left")))),
      );

      const outcome = yield* host.runCommand("deploy");
      yield* host.settle;
      const { answers } = yield* host.answersOf(outcome.interactionToken);

      expect(answers.at(-1)?.notice).toEqual({
        tone: "danger",
        text: "Couldn't finish this. Try again.",
      });
    }),
  );

  it.scoped("keeps the block moving with block-only updates after the text window", () =>
    Effect.gen(function* () {
      const steps = Array.makeBy(13, (index) => (index < 12 ? "building" : "live") as DeployStatus);
      const host = yield* makeTestHost(
        deploys(
          Stream.make(step("queued")).pipe(
            Stream.concat(
              Stream.fromIterable(steps).pipe(
                Stream.mapEffect((status) => Effect.as(Effect.sleep("10 minutes"), step(status))),
              ),
            ),
          ),
        ),
      );

      yield* host.runCommand("deploy");
      yield* host.settle;
      const updates = yield* host.pushesOf("invocations.update");
      const [blockOnly, last] = updates.slice(-2);

      expect(updates).toHaveLength(13);
      expect(blockOnly?.answer).toEqual({
        visibility: "public",
        block: { type: "deploy", props: { service: "api", status: "building" } },
      });
      expect(last).toMatchObject({ final: true, answer: { block: { props: { status: "live" } } } });
      expect(last?.answer.notice).toBeUndefined();
    }),
  );
});
