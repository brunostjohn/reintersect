import { describe, expect, it } from "vitest";
import { isPublicLinkPlaceholder } from "./publicLinkPlaceholder";

describe("isPublicLinkPlaceholder", () => {
  it("reads the client's cuid token as a placeholder until the server swaps in the real one", () => {
    expect(isPublicLinkPlaceholder("tz4a98xxat96iws9zmbrgj3a")).toBe(true);
    expect(isPublicLinkPlaceholder("")).toBe(true);
  });

  it("treats a 43 character base64url token as real", () => {
    expect(isPublicLinkPlaceholder("Ab-_".repeat(10).concat("xyz"))).toBe(false);
  });
});
