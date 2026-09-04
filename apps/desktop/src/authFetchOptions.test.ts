import { createAuthClient } from "better-auth/client";
import { describe, expect, it, vi } from "vitest";
import { AUTH_FETCH_OPTIONS } from "./authFetchOptions";

vi.mock("@sentry/electron", () => ({ captureException: vi.fn(), withScope: vi.fn() }));

describe("desktop authentication transport", () => {
  it("sends the desktop product from production fetch options", async () => {
    const transport = vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
      const request = new Request(input, init);
      expect(request.headers.get("x-reintersect-product")).toBe("desktop");
      return Promise.resolve(Response.json(null));
    });
    const auth = createAuthClient({
      baseURL: "https://api.example.test/auth",
      fetchOptions: { ...AUTH_FETCH_OPTIONS, customFetchImpl: transport },
    });

    await auth.getSession();
    expect(transport).toHaveBeenCalledOnce();
  });
});
