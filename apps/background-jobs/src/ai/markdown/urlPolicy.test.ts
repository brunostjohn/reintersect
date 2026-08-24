import { describe, expect, it } from "vitest";
import { isAllowedAgentHref } from "./urlPolicy";

describe("isAllowedAgentHref", () => {
  it("allows safe public protocols", () => {
    expect(isAllowedAgentHref("https://example.com/path")).toBe(true);
    expect(isAllowedAgentHref("mailto:person@example.com")).toBe(true);
  });

  it("allows http only on the configured local dashboard origin", () => {
    const options = { allowedHttpOrigin: "http://localhost:5173" };

    expect(isAllowedAgentHref("http://localhost:5173/circles/general", options)).toBe(true);
    expect(isAllowedAgentHref("http://localhost:5174/circles/general", options)).toBe(false);
    expect(isAllowedAgentHref("http://localhost.evil:5173/circles/general", options)).toBe(false);
    expect(isAllowedAgentHref("http://localhost:5173.evil/circles/general", options)).toBe(false);
  });

  it("rejects http without the local dashboard exception", () => {
    expect(isAllowedAgentHref("http://localhost:5173/circles/general")).toBe(false);
  });
});
