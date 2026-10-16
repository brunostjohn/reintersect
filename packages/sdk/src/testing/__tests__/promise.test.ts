import type { EventPayload } from "@reintersect/sdk/app";
import { createReintersectApp, defineCommand } from "@reintersect/sdk/app";
import { provide } from "@reintersect/sdk/effect/app";
import {
  createTestHost,
  expectTree,
  ReintersectTestControlMissingError,
  testViewer,
  textOf,
} from "@reintersect/sdk/testing";
import { Effect, Layer, Ref } from "effect";
import { describe, expect, it, vi } from "vitest";
import { Deployments, Release, releases } from "./effectFixtures";
import { app, Launch, Picker } from "./fixtures";
import { blockValidator } from "./validator";

const grace = testViewer("Grace");
const owner = testViewer("Olu", { role: "owner" });

const makeHost = () =>
  createTestHost(app, { now: new Date("2026-10-05T09:00:00Z"), validator: blockValidator });

const decision = (id: string): EventPayload<"decision.published"> => ({
  decision: {
    id,
    conversationId: "conv_1",
    circleId: "circle_1",
    circleName: "Launches",
    title: "Ship it",
    summary: "We ship on Friday",
    url: "https://app.reintersect.com/d/1",
    version: 1,
    publishedAt: new Date("2026-10-05T09:00:00Z"),
  },
});

describe("createTestHost", () => {
  it("renders a block through the signed router and checks its tree", async () => {
    const host = makeHost();
    const block = await host.render(Launch, { title: "Spring" });

    expect(block.tree.attrs.summary).toBe("Spring is open");
    expect(textOf(block.tree)).toContain("Spring: open");
    expect(block.state).toEqual({ status: "open" });
    expect(await expectTree(block, { validator: blockValidator })).toEqual(block.tree);
  });

  it("acts with typed args and returns the next state, tree and notice", async () => {
    const host = makeHost();
    const block = await host.insert(Launch, { title: "Spring" });
    const result = await host.act(block, "approve", { by: "Ada" });

    expect(result.state).toEqual({ status: "approved" });
    expect(result.notice).toEqual({ tone: "success", text: "Approved by Ada for Ada" });
    expect(result.block.revision).toBe(1);
    expect(result.tree?.attrs.summary).toBe("Spring is approved");
  });

  it("presses buttons by label through the action table", async () => {
    const host = makeHost();
    const block = await host.insert(Launch, { title: "Spring" });
    const result = await host.as(grace).press(block, "Approve");

    expect(result.notice?.text).toBe("Approved by button for Grace");
  });

  it("hides creator-only controls from other viewers", async () => {
    const host = makeHost();
    const block = await host.insert(Launch, { title: "Spring" });

    expect(textOf(await host.visible(block))).toContain("Close");
    expect(textOf(await host.as(grace).visible(block))).not.toContain("Close");
    await expect(host.as(grace).press(block, "Close")).rejects.toMatchObject({
      _tag: "ReintersectTestControlMissingError",
    });
  });

  it("locks a block once an action returns final, until it is reopened", async () => {
    const host = makeHost();
    const block = await host.insert(Launch, { title: "Spring" });
    const closed = await host.press(block, "Close");

    expect(closed.final).toEqual({ summary: "Launch closed" });
    await expect(host.act(block, "approve", { by: "Ada" })).rejects.toMatchObject({
      _tag: "ReintersectTestBlockFinalError",
    });
    await expect(host.as(grace).reopen(block)).rejects.toMatchObject({
      _tag: "ReintersectTestReopenRefusedError",
    });

    const reopened = await host.as(owner).reopen(block);
    expect(reopened.final).toBeUndefined();
  });

  it("submits forms with input, surfaces field errors and revalidates", async () => {
    const host = makeHost();
    const block = await host.insert(Launch, { title: "Spring" });
    const rejected = await host.press(block, "Save note", { text: "" });
    const saved = await host.act(block, "note", undefined, { text: "Looks good" });

    expect(rejected.fieldErrors).toEqual({ text: "Write a note first" });
    expect(saved.revalidated).toBe(true);
    expect(saved.block.renders).toBe(2);
    expect(textOf(saved.block.tree)).toContain("(Looks good)");
  });

  it("tallies viewer votes and runs onChange actions with them", async () => {
    const host = makeHost();
    const block = await host.insert(Launch, { title: "Spring" });

    await host.vote(block, "verdict", "go");
    await host.as(grace).vote(block, "verdict", "nogo");
    const counted = await host.as(owner).vote(block, "verdict", "go");

    expect(await host.tallies(block)).toEqual({ verdict: { go: 2, nogo: 1 } });
    expect(await host.voters(block, "verdict", "go")).toEqual(["member_ada", "member_olu"]);
    expect(counted.state).toMatchObject({ go: 2 });
    await expect(host.vote(block, "verdict", ["go", "nogo"])).rejects.toMatchObject({
      _tag: "ReintersectTestInputInvalidError",
    });
  });

  it("answers handler failures as delivery errors without their details", async () => {
    const host = makeHost();
    const block = await host.insert(Launch, { title: "Spring" });
    const failure = await host.press(block, "Crash").catch((error: unknown) => error);

    expect(failure).toMatchObject({
      _tag: "ReintersectTestDeliveryError",
      status: 500,
      code: "handler_failed",
    });
    expect(JSON.stringify(failure)).not.toContain("hunter2");
  });

  it("re-renders a stale block on view once its staleAfter passes", async () => {
    const host = makeHost();
    const block = await host.insert(Launch, { title: "Spring" });

    expect((await host.view(block)).renders).toBe(1);
    await host.advance("61 seconds");
    expect((await host.view(block)).renders).toBe(2);
    expect(await host.now()).toEqual(new Date("2026-10-05T09:01:01Z"));
  });

  it("runs select search actions and form submits with typed input", async () => {
    const host = makeHost();
    const block = await host.render(Picker, {});
    const options = await host.search(block, "owners", "Lovelace");
    const picked = await host.press(block, "Pick", { owner: "ada" });

    expect(options).toEqual([{ value: "ada", label: "Ada Lovelace" }]);
    expect(picked.tree?.attrs.summary).toBe("Owner ada");
  });

  it("resolves and searches references by pattern", async () => {
    const host = makeHost();
    const ticket = await host.resolveReference("https://tickets.example.com/t/7");
    const missing = await host.resolveReference("https://tickets.example.com/t/404");
    const hits = await host.searchReferences("ticket", "printer");

    expect(ticket).toMatchObject({ access: "granted", externalId: "7", title: "Ticket 7" });
    expect(ticket.block?.tree.attrs.summary).toBe("Ticket 7 is open");
    expect(missing).toEqual({ url: "https://tickets.example.com/t/404", access: "notFound" });
    expect(hits).toEqual([{ url: "https://tickets.example.com/t/1", title: "Found printer" }]);
    await expect(host.resolveReference("https://elsewhere.example.com/1")).rejects.toMatchObject({
      _tag: "ReintersectTestReferenceUnmatchedError",
    });
  });

  it("runs message actions", async () => {
    const host = makeHost();
    const outcome = await host.runMessageAction("launch", { text: "Autumn" });

    expect(outcome).toEqual({
      status: "answered",
      interactionToken: expect.any(String),
      visibility: "public",
      block: { type: "launch", props: { title: "Autumn" } },
    });
  });

  it("runs commands with their options", async () => {
    const host = makeHost();
    const outcome = await host.runCommand("launch", {
      title: "Autumn",
      owner: { kind: "member", memberId: "member_grace", name: "Grace" },
    });

    expect(outcome).toMatchObject({
      status: "answered",
      visibility: "public",
      block: { type: "launch", props: { title: "Autumn" } },
    });
    expect(JSON.stringify(outcome)).toContain("Starting Autumn for Grace");
  });

  it("sends a deferred answer with the interaction token", async () => {
    const host = makeHost();
    const outcome = await host.runMessageAction(
      "recap",
      { text: "Ship it" },
      { context: { conversation: { title: "Autumn launch" } } },
    );

    await host.settle();

    const [push] = await host.pushesOf("invocations.respond");

    expect(outcome).toMatchObject({ status: "deferred", visibility: "private" });
    expect(push).toMatchObject({
      interactionToken: outcome.status === "deferred" ? outcome.interactionToken : "",
      answer: { visibility: "private" },
    });
    expect(JSON.stringify(push?.answer.content)).toContain("Autumn launch");
  });

  it("answers with a failure notice when a deferred task throws", async () => {
    const reports = createReintersectApp({ name: "Reports" }).addCommand(
      defineCommand("report", { description: "Build the report" }, ({ defer }) =>
        defer(() => Promise.reject(new Error("The report service is down"))),
      ),
    );
    const host = createTestHost(reports);
    const outcome = await host.runCommand("report");

    await host.settle();

    expect(outcome).toMatchObject({ status: "deferred", visibility: "private" });
    expect(await host.pushesOf("invocations.respond")).toEqual([
      {
        operation: "invocations.respond",
        interactionToken: outcome.status === "deferred" ? outcome.interactionToken : "",
        answer: {
          visibility: "private",
          notice: {
            tone: "danger",
            text: "Couldn't finish this. Try again.",
          },
        },
      },
    ]);
  });

  it("keeps the answer's own visibility after a public deferral", async () => {
    const queue = createReintersectApp({ name: "Queue" }).addCommand(
      defineCommand("peek", { description: "Peek at the queue" }, ({ defer }) =>
        defer(async () => ({ visibility: "private" as const, notice: "The queue is empty" }), {
          visibility: "public",
        }),
      ),
    );
    const host = createTestHost(queue);
    const outcome = await host.runCommand("peek");

    await host.settle();

    expect(outcome).toMatchObject({ status: "deferred", visibility: "public" });
    expect(await host.expectPushed("invocations.respond")).toMatchObject({
      answer: { visibility: "private", notice: { tone: "neutral", text: "The queue is empty" } },
    });
  });

  it("refuses a deferral with an unknown visibility before running its task", async () => {
    const task = vi.fn(async () => ({ notice: "Done" }));
    const loose = createReintersectApp({ name: "Loose" }).addCommand(
      defineCommand("loose", { description: "Defer loosely" }, ({ defer }) =>
        defer(task, { visibility: "secret" as never }),
      ),
    );
    const host = createTestHost(loose);

    await expect(host.runCommand("loose")).rejects.toMatchObject({
      _tag: "ReintersectTestDeliveryError",
      status: 500,
      code: "invalid_result",
    });
    await host.settle();
    expect(task).not.toHaveBeenCalled();
    expect(await host.pushesOf("invocations.respond")).toEqual([]);
  });

  it("captures client pushes from events and applies them to stored blocks", async () => {
    const host = makeHost();
    const block = await host.insert(Launch, { title: "Spring" });
    const outcome = await host.emit("decision.published", decision(block.id));

    await host.settle();
    expect(outcome).toEqual({ handled: 1 });
    expect(
      await host.expectPushed("blocks.update", (push) => push.blockId === block.id),
    ).toMatchObject({
      type: "launch",
      state: { status: "approved" },
    });
    expect(await host.pushesOf("notifications.send")).toEqual([
      {
        operation: "notifications.send",
        memberId: "member_grace",
        text: "Ship it",
        link: undefined,
      },
    ]);

    const viewed = await host.view(block);
    expect(viewed.state).toEqual({ status: "approved" });
    expect(viewed.renders).toBe(2);
  });

  it("dedupes lifecycle deliveries by webhook id", async () => {
    const host = makeHost();
    const first = await host.emit("decision.published", decision("blk_x"), {
      webhookId: "msg_dup",
    });
    const second = await host.emit("decision.published", decision("blk_x"), {
      webhookId: "msg_dup",
    });

    expect(first).toEqual({ handled: 1 });
    expect(second).toEqual({ duplicate: true });
  });

  it("rejects with failures that print a readable mismatch", async () => {
    const host = makeHost();
    const block = await host.insert(Launch, { title: "Spring" });
    const failure = await host.press(block, "Missing").catch((error: unknown) => error);

    expect(failure).toBeInstanceOf(ReintersectTestControlMissingError);
    expect(() => expect(failure).toMatchObject({ label: "Other" })).toThrow(/to match object/);
  });

  it("releases the app services when disposed", async () => {
    const released = Ref.unsafeMake(false);
    const services = Layer.scoped(
      Deployments,
      Effect.acquireRelease(
        Effect.succeed({ promote: () => Effect.succeed("https://production.example.com") }),
        () => Ref.set(released, true),
      ),
    );
    const host = createTestHost(provide(releases, services));

    await host.render(Release, { title: "v2" });
    expect(Effect.runSync(Ref.get(released))).toBe(false);

    await host.dispose();
    expect(Effect.runSync(Ref.get(released))).toBe(true);
  });

  it("rejects trees that break the catalog rules", async () => {
    await expect(
      expectTree({
        type: "uiBlock",
        attrs: { catalog: 1, summary: "Broken" },
        content: [{ type: "uiMarquee" }],
      }),
    ).rejects.toMatchObject({ _tag: "ReintersectTestTreeInvalidError" });
  });
});
