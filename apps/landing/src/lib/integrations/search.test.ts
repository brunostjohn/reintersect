import type { IntegrationToolkit } from "./types";
import { describe, expect, it } from "vitest";
import { analyticsQuery, countLabel, isBuiltInToolkit, searchToolkits } from "./search";

interface ToolkitOptions {
  name: string;
  description?: string;
  groups?: IntegrationToolkit["groups"];
}

const toolkit = ({ name, description = "", groups = ["productivity"] }: ToolkitOptions) => ({
  slug: name.toLowerCase(),
  name,
  description,
  groups,
});

const TOOLKITS = [
  toolkit({ name: "Notion", description: "Docs and wikis for teams" }),
  toolkit({
    name: "Google Docs",
    description: "Write together",
    groups: ["productivity", "communication"],
  }),
  toolkit({ name: "Docusign", description: "Signatures" }),
  toolkit({ name: "Airtable", description: "Spreadsheet database" }),
  toolkit({ name: "Gmail", description: "Email", groups: ["communication"] }),
];

const names = (toolkits: readonly IntegrationToolkit[]) => toolkits.map((item) => item.name);

describe("searchToolkits", () => {
  it("returns everything in usage order without a query", () => {
    expect(names(searchToolkits({ toolkits: TOOLKITS, query: "  ", category: null }))).toEqual(
      names(TOOLKITS),
    );
  });

  it("ranks name prefixes, then names, then descriptions", () => {
    expect(names(searchToolkits({ toolkits: TOOLKITS, query: " DOC", category: null }))).toEqual([
      "Docusign",
      "Google Docs",
      "Notion",
    ]);
  });

  it("filters by category before matching", () => {
    expect(
      names(searchToolkits({ toolkits: TOOLKITS, query: "", category: "communication" })),
    ).toEqual(["Google Docs", "Gmail"]);
    expect(
      names(searchToolkits({ toolkits: TOOLKITS, query: "doc", category: "communication" })),
    ).toEqual(["Google Docs"]);
  });

  it("finds nothing for an unknown tool", () => {
    expect(searchToolkits({ toolkits: TOOLKITS, query: "zzz", category: null })).toEqual([]);
  });
});

describe("helpers", () => {
  it("formats the count label in en-US, rounded down", () => {
    expect(countLabel(1584)).toBe("1,500");
    expect(countLabel(99)).toBe("0");
  });

  it("trims, lowercases and caps the analytics query", () => {
    expect(analyticsQuery("  LinEar  ")).toBe("linear");
    expect(analyticsQuery("x".repeat(80))).toHaveLength(60);
  });

  it("badges only GitHub and Linear as built in", () => {
    expect(isBuiltInToolkit(toolkit({ name: "GitHub" }))).toBe(true);
    expect(isBuiltInToolkit(toolkit({ name: "Linear" }))).toBe(true);
    expect(isBuiltInToolkit(toolkit({ name: "Linear MCP" }))).toBe(false);
  });
});
