import { describe, expect, it } from "vitest";
import { EXTERNAL_REFERENCES_SECTION } from "./externalReferencesSection";

const body = EXTERNAL_REFERENCES_SECTION.split("\n\n").slice(1).join("\n\n");

describe("EXTERNAL_REFERENCES_SECTION", () => {
  it("names every provider a reference can point at", () => {
    expect(body).toContain("Linear issues, Granola notes, or GitHub repositories, PRs, workflows");
  });

  it("puts the record Reintersect keeps above the title the author saved", () => {
    expect(body).toContain("a title is the name whoever saved the reference typed");
    expect(body).toContain("prefer the kind and status on a Resources ledger line");
    expect(body).toContain("report a reference to an item marked removed instead");
  });

  it("teaches the web page tools outline first", () => {
    expect(body).toContain("call ViewLink with its identifier");
    expect(body).toContain("read the\nsummary first");
    expect(body).toContain("use FindInLink to locate a passage");
    expect(body).toContain('<Cite url="..." />');
  });

  it("stays a single paragraph under the heading", () => {
    expect(EXTERNAL_REFERENCES_SECTION.startsWith("## External references\n\n")).toBe(true);
    expect(body).not.toContain("\n\n");
  });
});
