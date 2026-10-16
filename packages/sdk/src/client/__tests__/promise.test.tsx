import { createReintersectClient, Image, Paragraph, renderPayload } from "@reintersect/sdk";
import { afterEach, describe, expect, it, vi } from "vitest";
import { Launch, pushApp, selfHostedApp, Ticket } from "./fixtures";
import { apiError, BASE_URL, wireBlock } from "./harness";

interface Captured {
  readonly method: string;
  readonly url: string;
  readonly authorization: string | null;
  readonly body: unknown;
}

const json = (status: number, body?: unknown) =>
  new Response(body === undefined ? null : JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });

const reply = {
  id: "rep_2",
  circleId: "circle_1",
  conversationId: "conv_1",
  parentReplyId: null,
  content: { type: "doc", content: [] },
  author: { id: "actor_1", kind: "app", displayName: "Pusher", avatarUrl: null, appStream: null },
  createdAt: "2026-10-05T09:00:00.000Z",
  updatedAt: "2026-10-05T09:00:00.000Z",
};

const fakeFetch = (respond: (request: Captured) => Response) => {
  const captured: Array<Captured> = [];
  const fetch = vi.fn<typeof globalThis.fetch>(async (input, init) => {
    const request = input instanceof Request ? input : new Request(input, init);
    const text = await request.text();
    const entry = {
      method: request.method,
      url: request.url,
      authorization: request.headers.get("authorization"),
      body: text.length === 0 ? undefined : JSON.parse(text),
    };
    captured.push(entry);
    return respond(entry);
  });

  return { captured, fetch };
};

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("createReintersectClient for apps", () => {
  it("returns data and typed errors as { data, error }", async () => {
    const { captured, fetch } = fakeFetch(({ method }) =>
      method === "GET"
        ? json(404, apiError("ReintersectAppBlockNotFoundError", { blockId: "blk_9" }))
        : json(200, wireBlock()),
    );
    const reintersect = createReintersectClient(pushApp, {
      token: "reiapp_token",
      baseUrl: BASE_URL,
      fetch,
    });

    const inserted = await reintersect.blocks.insert(Launch, {
      conversationId: "conv_1",
      props: { title: "Launch" },
    });
    const missing = await reintersect.blocks.get(Launch, "blk_9");

    expect(inserted.error).toBeNull();
    expect(inserted.data?.state).toEqual({ status: "open" });
    expect(missing.data).toBeNull();
    expect(missing.error).toMatchObject({
      _tag: "ReintersectAppBlockNotFoundError",
      blockId: "blk_9",
    });
    expect(captured.map(({ authorization }) => authorization)).toEqual([
      "Bearer reiapp_token",
      "Bearer reiapp_token",
    ]);
  });

  it("pushes references, sends notifications and creates replies", async () => {
    const { captured, fetch } = fakeFetch(({ url }) => {
      if (url.endsWith("/v0/references")) return json(200, { applied: true, version: 2 });
      if (url.endsWith("/v0/replies")) return json(200, reply);
      return json(202);
    });
    const reintersect = createReintersectClient(pushApp, {
      token: "reiapp_token",
      baseUrl: BASE_URL,
      fetch,
    });

    const pushed = await reintersect.references.push({
      kind: Ticket.kind,
      externalId: "T-1",
      fields: { title: "Fix the build", status: { state: "running", label: "In progress" } },
      version: 2,
    });
    await reintersect.references.revalidate({ kind: "ticket", externalId: "T-1" });
    await reintersect.notifications.send({ memberId: "mem_1", text: "Shipped" });
    const created = await reintersect.replies.create({
      replyTo: "rep_1",
      content: <Paragraph>Shipped</Paragraph>,
    });

    expect(pushed.data).toEqual({ applied: true, version: 2 });
    expect(created.data?.id).toBe("rep_2");
    expect(captured.map(({ method, url, body }) => [method, url, body])).toEqual([
      [
        "PUT",
        `${BASE_URL}/v0/references`,
        {
          kind: "ticket",
          externalId: "T-1",
          fields: { title: "Fix the build", status: { state: "running", label: "In progress" } },
          version: 2,
        },
      ],
      ["POST", `${BASE_URL}/v0/references/revalidate`, { kind: "ticket", externalId: "T-1" }],
      ["POST", `${BASE_URL}/v0/notifications`, { memberId: "mem_1", text: "Shipped" }],
      [
        "POST",
        `${BASE_URL}/v0/replies`,
        {
          replyTo: "rep_1",
          content: {
            type: "doc",
            content: [{ type: "paragraph", content: [{ type: "text", text: "Shipped" }] }],
          },
        },
      ],
    ]);
  });

  it("writes into chat circles, answers invocations and sends stream events", async () => {
    const { captured, fetch } = fakeFetch(({ url }) => {
      if (url.endsWith("/v0/replies")) return json(200, { ...reply, conversationId: null });
      if (url.endsWith("/v0/blocks")) return json(200, wireBlock({ conversationId: null }));
      if (url.endsWith("/v0/invocations/respond")) return json(200, { invocationId: "inv_1" });
      return json(200, {
        conversationId: "conv_9",
        url: "https://app.example.com/c/9",
        created: true,
      });
    });
    const reintersect = createReintersectClient(pushApp, {
      token: "reiapp_token",
      baseUrl: BASE_URL,
      fetch,
    });

    const created = await reintersect.replies.create({
      circleId: "circle_1",
      content: <Paragraph>Shipped</Paragraph>,
    });
    const inserted = await reintersect.blocks.insert(Launch, {
      circleId: "circle_1",
      props: { title: "Launch" },
    });
    const answered = await reintersect.invocations.respond({
      interactionToken: "reiinv_1",
      answer: {
        visibility: "public",
        content: <Paragraph>Done</Paragraph>,
        block: Launch.insert({ title: "Launch" }),
        notice: "Shipped",
      },
    });
    const event = await reintersect.streams.sendEvent({
      circleId: "circle_1",
      threadKey: "deploy:web",
      markdown: "Deploy **finished**",
    });

    expect(created.data).toMatchObject({ circleId: "circle_1", conversationId: null });
    expect(inserted.data).toMatchObject({ circleId: "circle_1", conversationId: null });
    expect(answered).toEqual({ data: { invocationId: "inv_1" }, error: null });
    expect(event.data).toEqual({
      conversationId: "conv_9",
      url: "https://app.example.com/c/9",
      created: true,
    });
    expect(captured.map(({ url, body }) => [url.replace(BASE_URL, ""), body])).toEqual([
      ["/v0/replies", { circleId: "circle_1", content: expect.objectContaining({ type: "doc" }) }],
      ["/v0/blocks", { type: "launch", props: { title: "Launch" }, circleId: "circle_1" }],
      [
        "/v0/invocations/respond",
        {
          interactionToken: "reiinv_1",
          answer: {
            visibility: "public",
            content: {
              type: "doc",
              content: [{ type: "paragraph", content: [{ type: "text", text: "Done" }] }],
            },
            block: { type: "launch", props: { title: "Launch" } },
            notice: { tone: "neutral", text: "Shipped" },
          },
        },
      ],
      [
        "/v0/streams/events",
        { circleId: "circle_1", threadKey: "deploy:web", markdown: "Deploy **finished**" },
      ],
    ]);
  });

  it("rejects stream content that uploads or mentions before sending", async () => {
    const { captured, fetch } = fakeFetch(() => json(200, {}));
    const reintersect = createReintersectClient(pushApp, { token: "reiapp_token", fetch });

    const result = await reintersect.streams.sendEvent({
      circleId: "circle_1",
      content: <Image alt="Graph" name="graph.png" source={new Uint8Array([1])} type="image/png" />,
    });

    expect(result.error).toMatchObject({ _tag: "ReintersectSdkInvalidInputError" });
    expect(captured).toHaveLength(0);
  });

  it("mints install tokens through the supplied fetch", async () => {
    const { captured, fetch } = fakeFetch(({ url }) =>
      url.endsWith("/access-tokens")
        ? json(200, { token: "reiapp_minted", expires_at: "2099-01-01T00:00:00Z" })
        : json(202),
    );
    const reintersect = createReintersectClient(pushApp, {
      installId: "inst_1",
      baseUrl: BASE_URL,
      clientCredentials: { clientId: "client_1", clientSecret: "shh" },
      fetch,
    });

    const sent = await reintersect.notifications.send({ memberId: "mem_1", text: "Shipped" });

    expect(sent).toEqual({ data: undefined, error: null });
    expect(captured.map(({ url, authorization }) => [url, authorization])).toEqual([
      [`${BASE_URL}/v0/apps/installs/inst_1/access-tokens`, `Basic ${btoa("client_1:shh")}`],
      [`${BASE_URL}/v0/notifications`, "Bearer reiapp_minted"],
    ]);
  });

  it("rejects uploads locally", async () => {
    const { captured, fetch } = fakeFetch(() => json(200, reply));
    const reintersect = createReintersectClient(pushApp, { token: "reiapp_token", fetch });

    const result = await reintersect.replies.create({
      conversationId: "conv_1",
      content: <Image alt="Graph" name="graph.png" source={new Uint8Array([1])} type="image/png" />,
    });

    expect(result.error).toMatchObject({
      _tag: "ReintersectSdkInvalidInputError",
      path: ["content"],
    });
    expect(captured).toHaveLength(0);
  });

  it("keeps the API-key client and rejects incomplete app configuration", () => {
    vi.stubEnv("REINTERSECT_APP_CLIENT_ID", "");
    vi.stubEnv("REINTERSECT_APP_CLIENT_SECRET", "");

    const apiKeyClient = createReintersectClient({ apiKey: "rei_test", baseUrl: BASE_URL });

    expect(apiKeyClient.identity.whoami).toBeTypeOf("function");
    expect(() => createReintersectClient(pushApp, { token: " " })).toThrow(
      expect.objectContaining({ _tag: "ReintersectAppConfigurationError" }),
    );
    expect(() => createReintersectClient(selfHostedApp, { installId: "inst_1" })).toThrow(
      expect.objectContaining({ _tag: "ReintersectAppConfigurationError" }),
    );
  });
});

describe("renderPayload", () => {
  it("renders JSX into the document JSON the API accepts", async () => {
    const rendered = await renderPayload(<Paragraph>Ready</Paragraph>);
    const upload = await renderPayload(
      <Image alt="Graph" name="graph.png" source={new Uint8Array([1])} type="image/png" />,
    );

    expect(rendered).toEqual({
      data: {
        type: "doc",
        content: [{ type: "paragraph", content: [{ type: "text", text: "Ready" }] }],
      },
      error: null,
    });
    expect(upload.error?._tag).toBe("ReintersectSdkInvalidInputError");
  });
});
