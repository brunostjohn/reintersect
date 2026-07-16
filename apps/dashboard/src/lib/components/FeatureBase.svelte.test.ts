import { cleanup, render } from "@testing-library/svelte";
import { afterEach, describe, expect, it, vi } from "vitest";

const featurebaseMocks = vi.hoisted(() => ({
  boot: vi.fn(),
  clearConfig: vi.fn(),
  destroyChangelog: vi.fn(),
  initChangelog: vi.fn(),
  shutdown: vi.fn(),
  update: vi.fn(),
}));

const authMock = vi.hoisted(() => ({
  setFeaturebaseToken: (_token: string | undefined): void => undefined,
}));

vi.mock("featurebase-js", () => ({
  default: featurebaseMocks.boot,
  clearConfig: featurebaseMocks.clearConfig,
  destroyChangelog: featurebaseMocks.destroyChangelog,
  initChangelog: featurebaseMocks.initChangelog,
  shutdown: featurebaseMocks.shutdown,
  update: featurebaseMocks.update,
}));

vi.mock("$lib/components/authGuard/context", async () => {
  const { fromStore, writable } = await import("svelte/store");
  const featurebaseToken = writable<string | undefined>("user-a-token");
  const reactiveToken = fromStore(featurebaseToken);
  authMock.setFeaturebaseToken = featurebaseToken.set;

  return {
    useAuthContext: () => ({
      get featurebaseToken() {
        return reactiveToken.current;
      },
    }),
  };
});

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  vi.unstubAllEnvs();
  authMock.setFeaturebaseToken("user-a-token");
});

describe("FeatureBase", () => {
  it("identifies the signed-in user only through the universal SDK boot", async () => {
    vi.stubEnv("VITE_PLAYWRIGHT", "");
    const { default: FeatureBase } = await import("./FeatureBase.svelte");

    render(FeatureBase);

    await vi.waitFor(() =>
      expect(featurebaseMocks.boot).toHaveBeenCalledExactlyOnceWith(
        expect.objectContaining({ featurebaseJwt: "user-a-token" }),
      ),
    );
    expect(featurebaseMocks.update).not.toHaveBeenCalled();
  });

  it("tears down the previous identity before booting a new login", async () => {
    vi.stubEnv("VITE_PLAYWRIGHT", "");
    const { default: FeatureBase } = await import("./FeatureBase.svelte");
    const firstLogin = render(FeatureBase);

    await vi.waitFor(() => expect(featurebaseMocks.boot).toHaveBeenCalledOnce());

    firstLogin.unmount();

    expect(featurebaseMocks.destroyChangelog).toHaveBeenCalledOnce();
    expect(featurebaseMocks.shutdown).toHaveBeenCalledOnce();
    expect(featurebaseMocks.clearConfig).toHaveBeenCalledOnce();

    authMock.setFeaturebaseToken("user-b-token");
    render(FeatureBase);

    await vi.waitFor(() =>
      expect(featurebaseMocks.boot).toHaveBeenNthCalledWith(
        2,
        expect.objectContaining({ featurebaseJwt: "user-b-token" }),
      ),
    );
  });

  it("re-identifies only when a refreshed JWT changes", async () => {
    vi.stubEnv("VITE_PLAYWRIGHT", "");
    const { default: FeatureBase } = await import("./FeatureBase.svelte");
    render(FeatureBase);

    await vi.waitFor(() => expect(featurebaseMocks.boot).toHaveBeenCalledOnce());
    authMock.setFeaturebaseToken("user-a-token");
    await Promise.resolve();
    expect(featurebaseMocks.boot).toHaveBeenCalledOnce();

    authMock.setFeaturebaseToken("user-a-refreshed-token");

    await vi.waitFor(() =>
      expect(featurebaseMocks.boot).toHaveBeenNthCalledWith(
        2,
        expect.objectContaining({ featurebaseJwt: "user-a-refreshed-token" }),
      ),
    );
    expect(featurebaseMocks.destroyChangelog).toHaveBeenCalledOnce();
    expect(featurebaseMocks.shutdown).toHaveBeenCalledOnce();
    expect(featurebaseMocks.clearConfig).toHaveBeenCalledOnce();
  });
});
