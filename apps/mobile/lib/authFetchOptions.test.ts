/// <reference types="jest" />

import { captureException } from "@sentry/react-native";
import { AUTH_FETCH_OPTIONS } from "./authFetchOptions";

jest.mock("@sentry/react-native", () => ({
  captureException: jest.fn(),
  withScope: (run: (scope: object) => void) =>
    run({ setContext: jest.fn(), setFingerprint: jest.fn() }),
}));

describe("mobile authentication fetch options", () => {
  it("attributes requests to mobile in the production client configuration", () => {
    expect(AUTH_FETCH_OPTIONS.headers["x-reintersect-product"]).toBe("mobile");
  });

  it("does not attach authentication request details to telemetry", () => {
    const { onError } = AUTH_FETCH_OPTIONS;
    onError({
      error: { status: 401 },
      request: {
        method: "GET",
        url: new URL("https://api.example.com/auth/callback?code=private-code"),
        headers: new Headers({ cookie: "private-cookie" }),
      },
    } as Parameters<typeof onError>[0]);

    expect(captureException).toHaveBeenCalledWith(new Error("Auth request failed"));
    expect(JSON.stringify(jest.mocked(captureException).mock.calls)).not.toContain("private-");
  });
});
