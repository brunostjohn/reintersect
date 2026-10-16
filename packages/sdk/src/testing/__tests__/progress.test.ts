import { createReintersectApp, defineCommand, defineMessageAction } from "@reintersect/sdk/app";
import { createTestHost } from "@reintersect/sdk/testing";
import { Deferred, type Duration, Effect } from "effect";
import { describe, expect, it } from "vitest";
import { Deploy, FAILURE_NOTICE, Release, statusesOf, step } from "./progressFixtures";

const gate = () => Effect.runSync(Deferred.make<void>());

const passed = (opened: Deferred.Deferred<void>) => Effect.runPromise(Deferred.await(opened));

const open = (opened: Deferred.Deferred<void>) =>
  Effect.runSync(Deferred.succeed(opened, undefined));

const ready = () => Effect.runPromise(Effect.void);

const realWork = (millis: number) => new Promise((resolve) => setTimeout(resolve, millis));

interface OutcomeAfterOptions<T> {
  readonly host: { readonly advance: (duration: Duration.DurationInput) => Promise<void> };
  readonly started: Deferred.Deferred<void>;
  readonly pending: Promise<T>;
  readonly advance: Duration.DurationInput;
}

const outcomeAfter = async <T>({ host, started, pending, advance }: OutcomeAfterOptions<T>) => {
  await passed(started);
  await host.advance(advance);

  return await pending;
};

const tokenOf = (outcome: { readonly interactionToken: string }) => outcome.interactionToken;

describe("streamed answers from async generators", () => {
  it("answers with a fast first yield and finishes with final", async () => {
    const app = createReintersectApp({ name: "Deploys" })
      .addBlock(Deploy)
      .addCommand(
        defineCommand("deploy", { description: "Deploy the API" }, async function* () {
          await ready();
          yield step("queued");
          yield step("live");
        }),
      );
    const host = createTestHost(app);
    const outcome = await host.runCommand("deploy");

    await host.settle();

    const { answers, final } = await host.answersOf(tokenOf(outcome));

    expect(outcome).toMatchObject({ status: "answered", block: { props: { status: "queued" } } });
    expect(statusesOf(answers)).toEqual(["queued", "live"]);
    expect(final).toBe(true);
    expect(await host.expectPushed("invocations.update", (push) => push.final)).toMatchObject({
      answer: { visibility: "public", block: { props: { status: "live" } } },
    });
  });

  it("defers a slow first yield, then responds and updates", async () => {
    const started = gate();
    const opened = gate();
    const app = createReintersectApp({ name: "Deploys" })
      .addBlock(Deploy)
      .addCommand(
        defineCommand(
          "deploy",
          { description: "Deploy the API", progress: { visibility: "public" } },
          async function* () {
            open(started);
            await passed(opened);
            yield step("building");
            return step("live");
          },
        ),
      );
    const host = createTestHost(app);
    const outcome = await outcomeAfter({
      host,
      started,
      pending: host.runCommand("deploy"),
      advance: "3 seconds",
    });

    open(opened);
    await host.settle();

    const progression = await host.expectProgression(tokenOf(outcome), [
      (answer) => answer.block?.props.status === "building",
      (answer) => answer.block?.props.status === "live",
    ]);

    expect(outcome).toMatchObject({ status: "deferred", visibility: "public" });
    expect(await host.expectPushed("invocations.respond")).toMatchObject({
      streaming: true,
      answer: { block: { props: { status: "building" } } },
    });
    expect(statusesOf(progression.answers)).toEqual(["building", "live"]);
  });

  it("answers a first yield that waits on real work shorter than the budget", async () => {
    const app = createReintersectApp({ name: "Deploys" })
      .addBlock(Deploy)
      .addCommand(
        defineCommand("deploy", { description: "Deploy the API" }, async function* () {
          await realWork(10);
          yield step("queued");
          return step("live");
        }),
      );
    const host = createTestHost(app);
    const outcome = await host.runCommand("deploy");

    await host.settle();

    expect(outcome).toMatchObject({ status: "answered", block: { props: { status: "queued" } } });
  });

  it("defers a first answer that waits only on the budget once real time crosses it", async () => {
    const started = gate();
    const opened = gate();
    const app = createReintersectApp({ name: "Deploys" })
      .addBlock(Deploy)
      .addCommand(
        defineCommand("deploy", { description: "Deploy the API" }, async function* () {
          open(started);
          await passed(opened);
          yield step("live");
        }),
      );
    const host = createTestHost(app);
    const outcome = await outcomeAfter({
      host,
      started,
      pending: host.runCommand("deploy"),
      advance: "2990 millis",
    });

    open(opened);
    await host.settle();

    expect(outcome).toMatchObject({ status: "deferred" });
    expect((await host.answersOf(tokenOf(outcome))).final).toBe(true);
  });

  it("marks a deferred stream's first answer and finishes it when the stream fails", async () => {
    const started = gate();
    const opened = gate();
    const app = createReintersectApp({ name: "Deploys" })
      .addBlock(Deploy)
      .addCommand(
        defineCommand("deploy", { description: "Deploy the API" }, async function* () {
          open(started);
          await passed(opened);
          yield step("building");
          throw new Error("The build server is down");
        }),
      );
    const host = createTestHost(app);
    const outcome = await outcomeAfter({
      host,
      started,
      pending: host.runCommand("deploy"),
      advance: "3 seconds",
    });

    open(opened);
    await host.settle();

    expect(outcome).toMatchObject({ status: "deferred" });
    expect(await host.expectPushed("invocations.respond")).toMatchObject({ streaming: true });
    expect(await host.expectPushed("invocations.update")).toMatchObject({
      final: true,
      answer: { visibility: "public", notice: FAILURE_NOTICE },
    });
  });

  it("closes a deferred stream that fails before its first answer", async () => {
    const started = gate();
    const opened = gate();
    const app = createReintersectApp({ name: "Deploys" })
      .addBlock(Deploy)
      .addCommand(
        defineCommand("deploy", { description: "Deploy the API" }, async function* () {
          open(started);
          await passed(opened);
          await Effect.runPromise(Effect.die("The build server is down"));
          yield step("live");
        }),
      );
    const host = createTestHost(app);
    const outcome = await outcomeAfter({
      host,
      started,
      pending: host.runCommand("deploy"),
      advance: "3 seconds",
    });

    open(opened);
    await host.settle();

    const failure = { visibility: "private", notice: FAILURE_NOTICE };

    expect(outcome).toMatchObject({ status: "deferred" });
    expect(await host.expectPushed("invocations.respond")).toMatchObject({
      streaming: true,
      answer: failure,
    });
    expect(await host.pushesOf("invocations.update")).toEqual([
      expect.objectContaining({ final: true, answer: failure }),
    ]);
    expect((await host.answersOf(tokenOf(outcome))).final).toBe(true);
  });

  it("keeps only the latest value between updates", async () => {
    const opened = gate();
    const app = createReintersectApp({ name: "Deploys" })
      .addBlock(Deploy)
      .addCommand(
        defineCommand("deploy", { description: "Deploy the API" }, async function* () {
          yield step("queued");
          await passed(opened);
          yield step("building");
          yield step("deploying");
          yield step("live");
        }),
      );
    const host = createTestHost(app);
    const outcome = await host.runCommand("deploy");

    open(opened);
    await host.settle();

    const { answers, final } = await host.answersOf(tokenOf(outcome));

    expect(statusesOf(answers)).toEqual(["queued", "live"]);
    expect(final).toBe(true);
  });

  it("finishes with the failure notice when a later yield changes visibility", async () => {
    const app = createReintersectApp({ name: "Deploys" })
      .addBlock(Deploy)
      .addCommand(
        defineCommand("deploy", { description: "Deploy the API" }, async function* () {
          await ready();
          yield step("queued");
          yield { ...step("live"), visibility: "private" as const };
        }),
      );
    const host = createTestHost(app);
    const outcome = await host.runCommand("deploy");

    await host.settle();

    const { answers, final } = await host.answersOf(tokenOf(outcome));

    expect(answers.at(-1)).toEqual({ visibility: "public", notice: FAILURE_NOTICE });
    expect(final).toBe(true);
  });

  it("finishes with the failure notice when a later yield swaps the block", async () => {
    const app = createReintersectApp({ name: "Deploys" })
      .addBlock(Deploy)
      .addBlock(Release)
      .addMessageAction(
        defineMessageAction("ship", { label: "Ship it" }, async function* () {
          await ready();
          yield step("queued");
          yield { visibility: "public" as const, block: Release.insert({ version: "2.0" }) };
        }),
      );
    const host = createTestHost(app);
    const outcome = await host.runMessageAction("ship", { text: "Ship it" });

    await host.settle();

    const { answers } = await host.answersOf(tokenOf(outcome));

    expect(statusesOf(answers)).toEqual(["queued", FAILURE_NOTICE.text]);
    expect(await host.pushesOf("invocations.update")).toHaveLength(1);
  });

  it("finishes with the failure notice when the generator throws mid-stream", async () => {
    const app = createReintersectApp({ name: "Deploys" })
      .addBlock(Deploy)
      .addCommand(
        defineCommand("deploy", { description: "Deploy the API" }, async function* () {
          await ready();
          yield step("building");
          throw new Error("The build server is down");
        }),
      );
    const host = createTestHost(app);
    const outcome = await host.runCommand("deploy");

    await host.settle();

    const { answers, final } = await host.answersOf(tokenOf(outcome));

    expect(answers).toEqual([
      expect.objectContaining({ block: expect.objectContaining({ type: "deploy" }) }),
      { visibility: "public", notice: FAILURE_NOTICE },
    ]);
    expect(final).toBe(true);
  });
});
