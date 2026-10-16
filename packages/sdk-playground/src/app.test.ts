import { createReintersectApp } from "@reintersect/sdk/app";
import { createTestHost } from "@reintersect/sdk/testing";
import { describe, expect, it } from "vitest";
import { app, Deploy, deployCommand } from "./app";

const immediately = () => Promise.resolve();

const quickDeploys = createReintersectApp({ name: "Playground" })
  .addBlock(Deploy)
  .addCommand(deployCommand(immediately));

const statusOf = (answer: { readonly block?: { readonly props: object } }) =>
  Reflect.get(answer.block?.props ?? {}, "status");

describe("playground app", () => {
  it("answers /deploy with the queued deployment block", async () => {
    const host = createTestHost(quickDeploys);
    const outcome = await host.runCommand("deploy", { service: "api", environment: "staging" });

    await host.settle();

    expect(outcome).toMatchObject({
      status: "answered",
      visibility: "public",
      block: {
        type: "deploy",
        props: { service: "api", environment: "staging", status: "queued" },
      },
    });
    expect(JSON.stringify(outcome)).toContain("Queued");
  });

  it("streams /deploy from queued to live and finishes the answer", async () => {
    const host = createTestHost(quickDeploys);
    const outcome = await host.runCommand("deploy", { service: "api", environment: "production" });

    await host.settle();

    const { answers } = await host.expectProgression(outcome.interactionToken, [
      (answer) => statusOf(answer) === "queued",
      (answer) => statusOf(answer) === "live",
    ]);

    expect(answers.at(-1)).toMatchObject({
      visibility: "public",
      block: { props: { service: "api", environment: "production", status: "live" } },
    });
    expect(JSON.stringify(answers.at(-1)?.content)).toContain("Live");
  });

  it("keeps a quiet deploy private", async () => {
    const outcome = await createTestHost(quickDeploys).runCommand("deploy", {
      service: "api",
      environment: "production",
      quiet: true,
    });

    expect(outcome).toMatchObject({ status: "answered", visibility: "private" });
  });

  it("recaps the conversation in a deferred, private answer", async () => {
    const host = createTestHost(app);

    const outcome = await host.runMessageAction(
      "recap",
      { text: "Where are we?" },
      { context: { conversation: { title: "Launch plan" } } },
    );

    await host.settle();

    const [response] = await host.pushesOf("invocations.respond");

    expect(outcome).toMatchObject({ status: "deferred", visibility: "private" });
    expect(response?.answer.visibility).toBe("private");
    expect(JSON.stringify(response?.answer.content)).toContain("Launch plan: 1 messages");
  });
});
