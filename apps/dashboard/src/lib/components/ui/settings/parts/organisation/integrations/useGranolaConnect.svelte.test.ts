import { Effect, Redacted } from "effect";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  GRANOLA_KEY_FAILED_LINE,
  GRANOLA_KEY_REJECTED_LINE,
  GRANOLA_REGISTER_FAILED_LINE,
  useGranolaConnect,
} from "./useGranolaConnect.svelte";

const API_KEY = "grn_live_super_secret_value";

const FOLDERS = [
  { id: "fol_design", name: "Design reviews", parentFolderId: null },
  { id: "fol_calls", name: "Customer calls", parentFolderId: null },
];

const mocks = vi.hoisted(() => ({
  capture: vi.fn(),
  connect: vi.fn(),
  folders: vi.fn(),
  register: vi.fn(),
}));

vi.mock("$lib/analytics", () => ({ analytics: { capture: mocks.capture } }));

vi.mock("$lib/effect", async () => {
  const { Effect: effect } = await import("effect");

  return {
    IntegrationsRPCClient: effect.succeed({
      ConnectGranolaWorkspace: mocks.connect,
      ListGranolaFolders: mocks.folders,
      RegisterGranolaWebhook: mocks.register,
    }),
    ReintersectClientRuntime: { runPromise: effect.runPromise },
  };
});

const rejectedGrant = Effect.fail({
  _tag: "IntegrationError",
  message: "The authorization attempt could not be completed",
  cause: { _tag: "IntegrationGrantRejectedCause", provider: "Granola" },
});

const capturedSteps = () =>
  mocks.capture.mock.calls.map(([event, properties]) => [event, properties]);

const capturedOutcomes = () =>
  mocks.capture.mock.calls.map(([, properties]) => `${properties.step}:${properties.outcome}`);

const verifiedStore = async () => {
  const store = useGranolaConnect();

  store.start();
  await store.verify(API_KEY);

  return store;
};

beforeEach(() => {
  mocks.capture.mockReset();
  mocks.connect.mockReset().mockImplementation(() => Effect.succeed({ integrationId: "wi_1" }));
  mocks.folders
    .mockReset()
    .mockImplementation(() => Effect.succeed({ folders: FOLDERS, cached: false }));
  mocks.register
    .mockReset()
    .mockImplementation(() => Effect.succeed({ registered: true, reason: undefined }));
});

describe("useGranolaConnect", () => {
  it("moves the key step to folders and then to instant sync", async () => {
    const store = useGranolaConnect();

    store.start();
    expect(store.open).toBe(true);
    expect(store.step).toBe("key");

    await store.verify(API_KEY);

    expect(store.step).toBe("folders");
    expect(store.keyError).toBeNull();
    expect(store.foldersStatus).toBe("ready");
    expect(store.folders).toEqual(FOLDERS);

    store.continueFromFolders(true);

    expect(store.step).toBe("sync");

    await store.register();

    expect(store.syncOutcome).toBe("registered");
    expect(store.syncError).toBeNull();

    store.finish();

    expect(store.open).toBe(false);
    expect(capturedOutcomes()).toEqual(["key:verified", "folders:linked", "sync:registered"]);
  });

  it("keeps the key step and explains a rejected key", async () => {
    mocks.connect.mockImplementation(() => rejectedGrant);
    const store = await verifiedStore();

    expect(store.step).toBe("key");
    expect(store.keyError).toBe(GRANOLA_KEY_REJECTED_LINE);
    expect(store.verifying).toBe(false);
    expect(mocks.folders).not.toHaveBeenCalled();
    expect(capturedOutcomes()).toEqual(["key:rejected"]);
  });

  it("never sends the key anywhere but the connect payload", async () => {
    await verifiedStore();

    const [payload] = mocks.connect.mock.calls[0];

    expect(Redacted.value(payload.apiKey)).toBe(API_KEY);
    expect(String(payload.apiKey)).not.toContain(API_KEY);
    expect(JSON.stringify(capturedSteps())).not.toContain(API_KEY);
  });

  it("explains an unreachable Granola without recording a step", async () => {
    mocks.connect.mockImplementation(() => Effect.fail({ _tag: "UnauthorizedError" }));
    const store = await verifiedStore();

    expect(store.keyError).toBe(GRANOLA_KEY_FAILED_LINE);
    expect(mocks.capture).not.toHaveBeenCalled();
  });

  it("marks the folder list as failed and retries it", async () => {
    mocks.folders.mockImplementation(() => Effect.fail({ _tag: "UnauthorizedError" }));
    const store = await verifiedStore();

    expect(store.step).toBe("folders");
    expect(store.foldersStatus).toBe("failed");

    mocks.folders.mockImplementation(() => Effect.succeed({ folders: FOLDERS, cached: false }));
    await store.loadFolders();

    expect(store.foldersStatus).toBe("ready");
  });

  it("records the folder step as skipped when nothing was linked", async () => {
    const store = await verifiedStore();
    store.continueFromFolders(false);

    expect(capturedOutcomes()).toEqual(["key:verified", "folders:skipped"]);
  });

  it("records the plan and scope fallbacks and keeps the dialog open", async () => {
    mocks.register.mockImplementation(() => Effect.succeed({ registered: false, reason: "plan" }));
    const store = await verifiedStore();
    store.continueFromFolders(true);
    await store.register();

    expect(store.syncOutcome).toBe("plan");
    expect(store.open).toBe(true);

    mocks.register.mockImplementation(() => Effect.succeed({ registered: false, reason: "scope" }));
    await store.register();

    expect(store.syncOutcome).toBe("scope");
    expect(capturedOutcomes().slice(-2)).toEqual(["sync:plan", "sync:scope"]);
  });

  it("records the sync step as skipped when the dialog is finished without registering", async () => {
    const store = await verifiedStore();
    store.continueFromFolders(true);
    store.finish();

    expect(store.open).toBe(false);
    expect(capturedOutcomes().at(-1)).toBe("sync:skipped");
  });

  it("explains a failed registration and records no outcome", async () => {
    mocks.register.mockImplementation(() => Effect.fail({ _tag: "UnauthorizedError" }));
    const store = await verifiedStore();
    store.continueFromFolders(true);
    await store.register();

    expect(store.syncOutcome).toBeNull();
    expect(store.syncError).toBe(GRANOLA_REGISTER_FAILED_LINE);
    expect(capturedOutcomes()).toEqual(["key:verified", "folders:linked"]);
  });
});
