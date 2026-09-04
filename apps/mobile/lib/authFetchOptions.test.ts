/// <reference types="jest" />

import { AUTH_FETCH_OPTIONS } from "./authFetchOptions";

// biome-ignore lint/correctness/noUndeclaredVariables: Jest provides the native test runner mock API.
jest.mock("@sentry/react-native", () => ({
  captureException: () => undefined,
  withScope: () => undefined,
}));

describe("mobile authentication fetch options", () => {
  it("attributes requests to mobile in the production client configuration", () => {
    expect(AUTH_FETCH_OPTIONS.headers["x-reintersect-product"]).toBe("mobile");
  });
});
