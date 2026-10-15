import { expect, it } from "vitest";
import { isKlipyRequest } from "./klipyTelemetry";

it("excludes only KLIPY API requests from request telemetry", () => {
  expect(isKlipyRequest("https://api.klipy.com/api/v1/public/gifs/search?q=private-search")).toBe(
    true,
  );
  expect(isKlipyRequest("https://api.klipy.com.evil.test/search?q=other")).toBe(false);
  expect(isKlipyRequest("https://api.reintersect.com/search")).toBe(false);
  expect(isKlipyRequest(undefined)).toBe(false);
});
