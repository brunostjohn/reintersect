import { afterEach, describe, expect, it, vi } from "vitest";
import { createReintersectClient } from "./promiseClient";

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe("createReintersectClient", () => {
  it("uses a custom fetch and returns decoded data", async () => {
    const fetchImplementation = vi.fn<typeof fetch>((input, init) => {
      const request = input instanceof Request ? input : new Request(input, init);
      expect(request.headers.get("authorization")).toBe("Bearer rei_test");
      expect(request.headers.get("x-reintersect-product")).toBe("sdk");
      return Promise.resolve(
        new Response(
          JSON.stringify({
            access: "readWrite",
            memberId: "member-id",
            serverAddedField: "ignored",
            userId: "user-id",
            workspaceId: "workspace-id",
          }),
          { headers: { "content-type": "application/json" } },
        ),
      );
    });
    const client = createReintersectClient({
      apiKey: "rei_test",
      baseUrl: "https://example.com",
      fetch: fetchImplementation,
    });

    const result = await client.identity.whoami();
    await client.close();

    expect(result).toEqual({
      data: {
        access: "readWrite",
        memberId: "member-id",
        userId: "user-id",
        workspaceId: "workspace-id",
      },
      error: null,
    });
    expect(fetchImplementation).toHaveBeenCalledOnce();
  });

  it("throws configuration errors immediately", () => {
    vi.stubEnv("REINTERSECT_API_KEY", "");

    expect(() => createReintersectClient({ fetch: vi.fn<typeof fetch>() })).toThrowError(
      expect.objectContaining({ _tag: "ReintersectSdkMissingApiKeyError" }),
    );
    expect(() =>
      createReintersectClient({ apiKey: "rei_test", baseUrl: "not a URL" }),
    ).toThrowError(expect.objectContaining({ _tag: "ReintersectSdkInvalidConfigurationError" }));
  });

  it("uses API key and base URL defaults from process.env", async () => {
    vi.stubEnv("REINTERSECT_API_KEY", "rei_environment");
    vi.stubEnv("REINTERSECT_BASE_URL", "https://environment.example.com/");
    const fetchImplementation = vi.fn<typeof fetch>((input, init) => {
      const request = input instanceof Request ? input : new Request(input, init);
      expect(request.url).toBe("https://environment.example.com/v0/identity/whoami");
      expect(request.headers.get("authorization")).toBe("Bearer rei_environment");

      return Promise.resolve(
        new Response(
          JSON.stringify({
            access: "readWrite",
            memberId: "member-id",
            userId: "user-id",
            workspaceId: "workspace-id",
          }),
          { headers: { "content-type": "application/json" } },
        ),
      );
    });
    vi.stubGlobal("fetch", fetchImplementation);
    const client = createReintersectClient();

    const result = await client.identity.whoami();
    await client.close();

    expect(result.error).toBeNull();
    expect(fetchImplementation).toHaveBeenCalledOnce();
  });

  it("rejects caller cancellation with AbortError", async () => {
    const client = createReintersectClient({
      apiKey: "rei_test",
      baseUrl: "https://example.com",
      fetch: vi.fn<typeof fetch>(),
    });
    const controller = new AbortController();
    controller.abort();

    await expect(client.identity.whoami({ signal: controller.signal })).rejects.toMatchObject({
      name: "AbortError",
    });
    await client.close();
  });
});
