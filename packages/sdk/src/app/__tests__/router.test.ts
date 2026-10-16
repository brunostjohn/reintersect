import { describe, expect, it } from "@effect/vitest";
import { Effect } from "effect";
import { vi } from "vitest";
import { blockTreeIssues } from "#components/__tests__/blockValidator";
import { app, deliver, deliveredTicket, ENV, installs, SIGNING_SECRET } from "./deliveryApp";
import { AUTHOR, contextMessage, INVOCATION, messageActionRunData } from "./invocationData";

const isValidTree = async (tree: unknown) =>
  (await Effect.runPromise(blockTreeIssues(tree))) === "valid";

describe("delivery router", () => {
  it("renders a block into a valid tree with its action table", async () => {
    const { body, status } = await deliver("block.render", {
      block: deliveredTicket(),
      mode: "interactive",
    });

    expect(status).toBe(200);
    expect(await isValidTree(body.tree)).toBe(true);
    expect(body.actions).toEqual({
      a0: { name: "close", args: { reason: "done" } },
      a1: { name: "explode" },
    });
  });

  it("runs an action with typed context and re-renders the merged state", async () => {
    const { body, status } = await deliver("block.action", {
      block: deliveredTicket(),
      action: { name: "close", args: { reason: "done" } },
      tallies: { "i:vote": { yes: 2, no: 0 } },
      invocationId: "inv_1",
      interactionToken: "reiint_token",
    });

    expect(status).toBe(200);
    expect(body).toMatchObject({
      state: { status: "closed" },
      tree: { attrs: { summary: "Printer is closed" } },
      notice: { tone: "neutral", text: "done by Ada for acme (3, 2 yes)" },
    });
    expect(await isValidTree(body.tree)).toBe(true);
  });

  it("rejects invalid args and unknown actions as semantic errors", async () => {
    const action = (name: string, args: unknown) =>
      deliver("block.action", {
        block: deliveredTicket(),
        action: { name, args },
        tallies: {},
        invocationId: "inv_1",
        interactionToken: "reiint_token",
      });

    expect(await action("close", { reason: 5 })).toMatchObject({
      status: 422,
      body: { error: { code: "invalid_args" } },
    });
    expect(await action("missing", {})).toMatchObject({
      status: 422,
      body: { error: { code: "unknown_action" } },
    });
  });

  it("never puts a handler failure's cause on the wire", async () => {
    const { body, status } = await deliver("block.action", {
      block: deliveredTicket(),
      action: { name: "explode" },
      tallies: {},
      invocationId: "inv_1",
      interactionToken: "reiint_token",
    });

    expect(status).toBe(500);
    expect(body).toEqual({
      error: { code: "handler_failed", message: 'Action "explode" failed.' },
    });
    expect(JSON.stringify(body)).not.toContain("hunter2");
  });

  it("inserts a block with its initial state and answers select searches", async () => {
    const inserted = await deliver("block.insert", {
      type: "ticket",
      props: { title: "Printer" },
      target: { conversationId: "conv_1" },
    });
    const searched = await deliver("select.search", {
      block: deliveredTicket(),
      action: { name: "search" },
      query: "pri",
    });

    expect(inserted).toMatchObject({ status: 200, body: { state: { status: "open" } } });
    expect(searched).toEqual({ status: 200, body: { options: [{ value: "a", label: "A pri" }] } });
  });

  it("resolves references in batches with previews and withheld items", async () => {
    const { body, status } = await deliver("reference.resolve", {
      items: [
        {
          kind: "issue",
          patternId: "issue",
          params: { id: "7" },
          url: "https://tickets.example.com/7",
        },
        {
          kind: "issue",
          patternId: "issue",
          params: { id: "404" },
          url: "https://tickets.example.com/404",
        },
      ],
    });
    const searched = await deliver("reference.search", { kind: "issue", query: "q", limit: 2 });

    expect(status).toBe(200);
    expect(body.items).toMatchObject([
      {
        url: "https://tickets.example.com/7",
        access: "granted",
        visibility: "restricted",
        externalId: "7",
        title: "Ticket 7",
        summary: "Ticket 7",
        updatedAt: "2026-10-04T10:00:00.000Z",
        block: { tree: { attrs: { summary: "Card 7" } }, actions: {} },
      },
      { url: "https://tickets.example.com/404", access: "notFound" },
    ]);
    expect(searched.body.items).toHaveLength(2);
  });

  it("answers message actions with content, blocks and notices", async () => {
    const run = (id: string) => deliver("messageAction.run", messageActionRunData(id, "Printer"));

    expect(await run("create-ticket")).toEqual({
      status: 200,
      body: { visibility: "public", block: { type: "ticket", props: { title: "Printer" } } },
    });
    expect(await run("plain")).toEqual({
      status: 200,
      body: { visibility: "public", block: { type: "ticket", props: { title: "Printer" } } },
    });
    expect(await run("noted")).toEqual({
      status: 200,
      body: { visibility: "public", notice: { tone: "success", text: "Noted Printer" } },
    });
    expect(await run("thanks")).toMatchObject({
      status: 200,
      body: { visibility: "private", content: { type: "doc" } },
    });
    expect(await run("orphan")).toMatchObject({
      status: 422,
      body: { error: { code: "unknown_block" } },
    });
    expect(await run("silent")).toEqual({ status: 200, body: { visibility: "public" } });
    expect(await run("later")).toEqual({ status: 202, body: { visibility: "private" } });
  });

  it("hands a message action the context it declared", async () => {
    const { body, status } = await deliver("messageAction.run", {
      ...messageActionRunData("summarize", "Printer"),
      context: {
        level: "conversation",
        message: contextMessage("Printer"),
        conversation: {
          id: "conv_1",
          title: "Printer",
          status: null,
          agreed: "Replace it",
          participants: [AUTHOR],
          messages: [contextMessage("Printer"), contextMessage("Toner", "msg_2")],
        },
      },
      surface: { kind: "dm", partnerMemberId: "member_2" },
    });

    expect(status).toBe(200);
    expect(JSON.stringify(body)).toContain("2 messages in dm");
  });

  it("runs commands with their options and rejects unknown ones", async () => {
    const command = (name: string) =>
      deliver("command.run", {
        command: name,
        options: { service: "api", env: "prod" },
        ...INVOCATION,
      });

    const deployed = await command("deploy");

    expect(deployed).toMatchObject({
      status: 200,
      body: { visibility: "private", notice: { tone: "neutral", text: "Queued" } },
    });
    expect(JSON.stringify(deployed.body.content)).toContain("Deploying api to prod");
    expect(await command("rollback")).toMatchObject({
      status: 422,
      body: { error: { code: "unknown_command" } },
    });
  });

  it("dedupes lifecycle deliveries on the webhook id and ignores unknown events", async () => {
    const installed = (webhookId: string) =>
      deliver(
        "app.installed",
        { scopes: [], config: { team: "acme" }, version: 4 },
        {
          webhookId,
          headers: { "reintersect-delivery": "lifecycle" },
        },
      );

    expect((await installed("msg_install")).status).toBe(200);
    expect((await installed("msg_install")).body).toEqual({ duplicate: true });
    expect(installs).toEqual(['v4 {"team":"acme"}']);
    expect(await deliver("future.event", {})).toEqual({ status: 200, body: { ignored: true } });
  });

  it("refuses a replayed interactive delivery so its action runs once", async () => {
    const replayed = { webhookId: "msg_replayed_action" };
    const close = () =>
      deliver(
        "block.action",
        {
          block: deliveredTicket(),
          action: { name: "close", args: { reason: "done" } },
          tallies: { "i:vote": { yes: 2, no: 0 } },
          invocationId: "inv_replayed",
          interactionToken: "reiint_token",
        },
        replayed,
      );

    expect((await close()).status).toBe(200);
    expect(await close()).toEqual({
      status: 400,
      body: {
        error: {
          code: "delivery_invalid",
          message: "The block.action delivery was already handled.",
        },
      },
    });
    expect(
      (await deliver("block.render", { block: deliveredTicket(), mode: "interactive" }, replayed))
        .status,
    ).toBe(400);
  });

  it("rejects bad signatures, missing secrets, inbound requests and non-deliveries", async () => {
    const forged = await deliver(
      "block.render",
      { block: deliveredTicket(), mode: "interactive" },
      { secret: `whsec_${btoa("another secret of thirty-two bytes")}` },
    );
    const unconfigured = await deliver(
      "block.render",
      { block: deliveredTicket(), mode: "interactive" },
      { env: { API_TOKEN: "tok" } },
    );
    const inbound = await deliver(
      "block.render",
      { block: deliveredTicket(), mode: "interactive" },
      { headers: { "reintersect-ingress": "inbound" } },
    );
    const get = await app.fetch(new Request("https://tickets.example.com/reintersect"), ENV);

    expect(forged).toMatchObject({ status: 401, body: { error: { code: "signature_invalid" } } });
    expect(unconfigured).toMatchObject({ status: 500, body: { error: { code: "configuration" } } });
    expect(inbound.status).toBe(404);
    expect(get.status).toBe(404);
    expect(SIGNING_SECRET.startsWith("whsec_")).toBe(true);
  });

  it("validates ArkType props and state at the delivery boundary", async () => {
    const render = (props: unknown) =>
      deliver("block.render", {
        block: { id: "blk_2", type: "ark-poll", props, state: { closed: false }, revision: 0 },
        mode: "interactive",
      });

    expect(await render({ question: "Lunch?" })).toMatchObject({
      status: 200,
      body: { tree: { attrs: { summary: "Lunch?" } } },
    });
    expect(await render({ question: "" })).toMatchObject({
      status: 422,
      body: { error: { code: "invalid_props", issues: [expect.stringContaining("question")] } },
    });
  });

  it("reports unknown blocks and missing piece env", async () => {
    const unknown = await deliver("block.render", {
      block: { ...deliveredTicket(), type: "nope" },
      mode: "interactive",
    });
    const missingEnv = await deliver(
      "block.action",
      {
        block: deliveredTicket(),
        action: { name: "close", args: { reason: "done" } },
        tallies: {},
        invocationId: "inv_1",
        interactionToken: "reiint_token",
      },
      { env: { REINTERSECT_APP_SIGNING_SECRET: SIGNING_SECRET } },
    );

    expect(unknown).toMatchObject({ status: 422, body: { error: { code: "unknown_block" } } });
    expect(missingEnv).toMatchObject({
      status: 500,
      body: {
        error: { code: "configuration", message: "The environment variable API_TOKEN is not set." },
      },
    });
  });

  it("claims lifecycle ids atomically so overlapping retries run once", async () => {
    const before = installs.length;
    const installed = () =>
      deliver(
        "app.installed",
        { scopes: [], config: {}, version: 5 },
        {
          webhookId: "msg_parallel",
          headers: { "reintersect-delivery": "lifecycle" },
        },
      );
    const results = await Promise.all([installed(), installed(), installed()]);

    expect(installs.length - before).toBe(1);
    expect(results.filter(({ body }) => "duplicate" in body)).toHaveLength(2);
  });

  it("only treats direct or dispatched requests as deliveries", async () => {
    const withIngress = (ingress: string) =>
      deliver(
        "block.render",
        { block: deliveredTicket(), mode: "interactive" },
        { headers: { "reintersect-ingress": ingress } },
      );

    expect((await withIngress("dispatch")).status).toBe(200);
    expect((await withIngress("inbound")).status).toBe(404);
    expect((await withIngress("future")).status).toBe(404);
  });

  it("answers failing reference items as unavailable and logs the cause app-side", async () => {
    const logged = vi.spyOn(console, "log").mockImplementation(() => undefined);
    const { body } = await deliver("reference.resolve", {
      items: [
        {
          kind: "issue",
          patternId: "issue",
          params: { id: "boom" },
          url: "https://tickets.example.com/boom",
        },
        {
          kind: "issue",
          patternId: "issue",
          params: { id: "8" },
          url: "https://tickets.example.com/8",
        },
      ],
    });
    const loud = await deliver("block.action", {
      block: deliveredTicket(),
      action: { name: "loud" },
      tallies: {},
      invocationId: "inv_1",
      interactionToken: "reiint_token",
    });

    const lines = logged.mock.calls.map((call) => call.join(" "));

    logged.mockRestore();
    expect(body.items).toMatchObject([
      { url: "https://tickets.example.com/boom", access: "unavailable" },
      { url: "https://tickets.example.com/8", access: "granted" },
    ]);
    expect(
      lines.some((line) => line.includes("Resolving https://tickets.example.com/boom failed")),
    ).toBe(true);
    expect(JSON.stringify(body)).not.toContain("rei_secret");
    expect(loud).toEqual({
      status: 500,
      body: {
        error: {
          code: "invalid_result",
          message: "block.action produced a result Reintersect cannot accept.",
        },
      },
    });
  });

  it("fails pieces that read install config when the delivery carries none", async () => {
    const missing = await deliver(
      "block.action",
      {
        block: deliveredTicket(),
        action: { name: "close", args: { reason: "done" } },
        tallies: {},
        invocationId: "inv_1",
        interactionToken: "reiint_token",
      },
      { config: undefined },
    );
    const malformed = await deliver(
      "block.action",
      {
        block: deliveredTicket(),
        action: { name: "close", args: { reason: "done" } },
        tallies: {},
        invocationId: "inv_1",
        interactionToken: "reiint_token",
      },
      { config: ["acme"] },
    );

    expect(missing).toMatchObject({ status: 500, body: { error: { code: "configuration" } } });
    expect(malformed).toMatchObject({ status: 400, body: { error: { code: "delivery_invalid" } } });
  });
});
