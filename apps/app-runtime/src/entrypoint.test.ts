import { afterEach, describe, expect, it, vi } from "vitest";
import { AppTail, Egress, worker } from "#entrypoint";
import {
  BACKEND_URL,
  CALLBACK_KEY,
  DISPATCH_ORIGIN,
  EGRESS_PARAMS,
  executionContext,
  fakeNamespace,
  runtimeEnv,
  traceItem,
} from "#fixtures";
import { gateway } from "#gateway";

const CREDENTIALS_URL = `${BACKEND_URL}/internal/apps/egress-credentials`;
const LOGS_URL = `${BACKEND_URL}/internal/apps/logs`;
const API_URL = `${BACKEND_URL}/v0/blocks`;
const PREVIEW_LOADER_ID = `app1:${"a".repeat(64)}:${"b".repeat(64)}`;

const respond = (request: Request) => {
  if (request.url === CREDENTIALS_URL)
    return Response.json({ headers: { authorization: "Bearer t" }, ttlSeconds: 60 });
  if (request.url === LOGS_URL) return new Response(null, { status: 204 });

  return Response.json({
    upstream: request.url,
    authorization: request.headers.get("authorization"),
  });
};

const network = () => {
  const native = vi.fn<typeof fetch>((input, init) =>
    Promise.resolve(respond(new Request(input, init))),
  );

  vi.stubGlobal("fetch", native);

  return native;
};

const requestedUrls = (native: ReturnType<typeof network>) =>
  native.mock.calls.map(([input, init]) => new Request(input, init).url);

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("dispatcher entrypoint", () => {
  it("answers unknown hosts and unsigned dispatches without touching apps", async () => {
    const apps = fakeNamespace({});
    const env = runtimeEnv({ apps: apps.namespace });

    const unknown = await worker.fetch(
      new Request("https://example.com/"),
      env,
      executionContext(),
    );
    const unsigned = await worker.fetch(
      new Request(`${DISPATCH_ORIGIN}/i/install_1/reintersect`, { method: "POST" }),
      env,
      executionContext(),
    );

    expect(unknown.status).toBe(404);
    expect(unsigned.status).toBe(401);
    expect(apps.invocations).toHaveLength(0);
  });

  it("serves Dynamic Worker egress through the Egress entrypoint with its props", async () => {
    const native = network();
    const egress = new Egress({ ...executionContext(), props: EGRESS_PARAMS }, runtimeEnv());

    const allowed = await egress.fetch(new Request("https://api.linear.app/graphql"));
    const api = await egress.fetch(new Request(API_URL));
    const blocked = await egress.fetch(new Request("https://evil.example.org/"));

    expect(await allowed.json()).toEqual({
      upstream: "https://api.linear.app/graphql",
      authorization: null,
    });
    expect(await api.json()).toEqual({ upstream: API_URL, authorization: "Bearer t" });
    expect(blocked.status).toBe(403);
    expect(requestedUrls(native)).toEqual([
      "https://api.linear.app/graphql",
      CREDENTIALS_URL,
      API_URL,
    ]);
  });

  it("ships Dynamic Worker logs through the AppTail entrypoint", async () => {
    const native = network();
    const tail = new AppTail(
      {
        ...executionContext(),
        props: {
          appId: "app1",
          installId: "install_dev",
          versionId: "version_4",
          scriptName: PREVIEW_LOADER_ID,
        },
      },
      runtimeEnv(),
    );

    await tail.tail([traceItem({ outcome: "exception" })]);

    expect(requestedUrls(native)).toEqual([LOGS_URL]);
  });
});

describe("gateway entrypoint", () => {
  const gatewayEnv = {
    APP_RUNTIME_BACKEND_URL: BACKEND_URL,
    APP_RUNTIME_CALLBACK_KEY: CALLBACK_KEY,
  };

  it("applies the outbound parameters from its environment", async () => {
    const native = network();

    const allowed = await gateway.fetch(new Request("https://api.linear.app/graphql"), {
      ...gatewayEnv,
      ...EGRESS_PARAMS,
    });
    const missing = await gateway.fetch(new Request("https://api.linear.app/graphql"), gatewayEnv);

    expect(allowed.status).toBe(200);
    expect(missing.status).toBe(502);
    expect(requestedUrls(native)).toEqual(["https://api.linear.app/graphql"]);
  });

  it("consumes WfP tail events attributed to the app that owns the script", async () => {
    const native = network();

    await gateway.tail(
      [
        traceItem({
          outcome: "exception",
          headers: {
            "reintersect-app": "app2",
            "reintersect-version": "version_3",
            "reintersect-ingress": "inbound",
          },
        }),
      ],
      gatewayEnv,
    );

    const [[input, init] = []] = native.mock.calls;
    const posted = await new Request(input ?? LOGS_URL, init).json();

    expect(posted).toMatchObject({
      entries: [{ deliveryId: null, appId: "app1", installId: null, versionId: "version_3" }],
    });
  });
});
