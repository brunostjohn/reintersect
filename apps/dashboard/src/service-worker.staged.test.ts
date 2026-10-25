import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

type Listener = (event: unknown) => void;

const mocks = vi.hoisted(() => ({
  run: vi.fn(() => Promise.resolve()),
  adopt: vi.fn(() => Promise.resolve()),
  sync: vi.fn(() => Promise.resolve()),
  registerSync: vi.fn(() => Promise.resolve()),
  listeners: new Map<string, Listener[]>(),
}));

vi.mock("@sentry/browser", () => ({ captureException: vi.fn(), flush: vi.fn(), init: vi.fn() }));
vi.mock("$service-worker", () => ({ build: [], files: [], prerendered: [], version: "test" }));
vi.mock("$env/static/public", () => ({ PUBLIC_SENTRY_DSN: "" }));
vi.mock("$lib/pwa/badge", () => ({ setBadge: vi.fn() }));
vi.mock("$lib/pwa/appShell", () => ({ registerAppShell: vi.fn() }));
vi.mock("$lib/pushNotifications/markPushNotificationRead", () => ({
  markPushNotificationRead: vi.fn(),
}));
vi.mock("$lib/components/chatSurface/staged/stagedWorker", async (importOriginal) => {
  const actual =
    await importOriginal<typeof import("$lib/components/chatSurface/staged/stagedWorker")>();

  return {
    ...actual,
    makeStagedWorker: (options: Parameters<typeof actual.makeStagedWorker>[0]) => ({
      ...actual.makeStagedWorker(options),
      run: mocks.run,
      adopt: mocks.adopt,
      sync: mocks.sync,
    }),
  };
});

const dispatch = (name: string, event: unknown) => {
  for (const listener of mocks.listeners.get(name) ?? []) listener(event);
};

beforeAll(async () => {
  vi.stubGlobal("self", {
    location: new URL("https://app.reintersect.com/service-worker.js"),
    registration: { sync: { register: mocks.registerSync } },
    clients: { matchAll: vi.fn(() => Promise.resolve([])) },
    addEventListener: (name: string, listener: Listener) =>
      mocks.listeners.set(name, [...(mocks.listeners.get(name) ?? []), listener]),
  });
  await import("./service-worker.js");
});

beforeEach(() => vi.clearAllMocks());

afterAll(() => vi.unstubAllGlobals());

describe("service worker staged uploads", () => {
  it("accepts a page's run request at once and keeps working until the run settles", async () => {
    const postMessage = vi.fn();
    const waitUntil = vi.fn();

    dispatch("message", {
      data: { type: "stagedRun", messageId: "message-1" },
      ports: [{ postMessage }],
      waitUntil,
    });

    expect(postMessage).toHaveBeenCalledExactlyOnceWith({ type: "stagedAccepted" });
    expect(mocks.run).toHaveBeenCalledExactlyOnceWith("message-1");
    expect(waitUntil).toHaveBeenCalledOnce();
    await expect(waitUntil.mock.calls[0]?.[0]).resolves.toBeUndefined();
  });

  it("leaves other page messages to their own handlers", () => {
    const waitUntil = vi.fn();

    dispatch("message", { data: { type: "SKIP_WAITING_LATER" }, ports: [], waitUntil });
    dispatch("message", { data: { type: "stagedRun" }, ports: [], waitUntil });
    dispatch("message", { data: { type: "stagedAdopt", messageIds: [] }, ports: [], waitUntil });
    dispatch("message", {
      data: { type: "stagedAdopt", messageIds: "message-1" },
      ports: [],
      waitUntil,
    });

    expect(mocks.run).not.toHaveBeenCalled();
    expect(mocks.adopt).not.toHaveBeenCalled();
    expect(waitUntil).not.toHaveBeenCalled();
  });

  it("adopts a closing page's messages and keeps working until every one settles", async () => {
    const waitUntil = vi.fn();

    dispatch("message", {
      data: { type: "stagedAdopt", messageIds: ["message-1", "message-2"] },
      ports: [],
      waitUntil,
    });

    expect(mocks.adopt).toHaveBeenCalledExactlyOnceWith(["message-1", "message-2"]);
    expect(mocks.run).not.toHaveBeenCalled();
    expect(waitUntil).toHaveBeenCalledOnce();
    await expect(waitUntil.mock.calls[0]?.[0]).resolves.toBeUndefined();
  });

  it("resumes pending uploads when Background Sync fires for them", async () => {
    const waitUntil = vi.fn();

    dispatch("sync", { tag: "reintersect-staged-messages", waitUntil });
    dispatch("sync", { tag: "something-else", waitUntil });

    expect(mocks.sync).toHaveBeenCalledOnce();
    expect(waitUntil).toHaveBeenCalledOnce();
    await expect(waitUntil.mock.calls[0]?.[0]).resolves.toBeUndefined();
  });

  it("fails the sync so the browser retries while a page still holds an upload", async () => {
    const waitUntil = vi.fn();

    mocks.sync.mockImplementationOnce(() => Promise.reject(new Error("StagedSyncIncomplete")));
    dispatch("sync", { tag: "reintersect-staged-messages", waitUntil });

    await expect(waitUntil.mock.calls[0]?.[0]).rejects.toThrow("StagedSyncIncomplete");
  });
});
