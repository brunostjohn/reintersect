import type { ComposioToolkitItem } from "./types";
import { describe, expect, it } from "vitest";
import { integrationsCatalog, integrationsPageData } from "./toolkits";

const EM_DASH = String.fromCharCode(0x20_14);

const item = (slug: string, overrides: Partial<ComposioToolkitItem> = {}) => ({
  slug,
  name: slug.toUpperCase(),
  meta: { description: `${slug} does things.`, categories: [{ id: "email", name: "Email" }] },
  ...overrides,
});

describe("integrationsCatalog", () => {
  it("keeps public toolkits in usage order and drops the rest", () => {
    const catalog = integrationsCatalog([
      item("gmail"),
      item("slack"),
      item("discordbot"),
      item("granola_mcp"),
      item("weather", { no_auth: true }),
      item("local", { is_local_toolkit: true }),
      item("mine", { type: "custom" }),
      item("notion"),
      item("gmail", { name: "Second Gmail" }),
    ]);

    expect(catalog.toolkits.map((toolkit) => toolkit.slug)).toEqual(["gmail", "notion"]);
    expect(catalog.toolkits[0]?.name).toBe("GMAIL");
  });

  it("maps categories to page groups, and anything unmapped to other", () => {
    const catalog = integrationsCatalog([
      item("crm", {
        meta: {
          description: "",
          categories: [
            { id: "crm", name: "CRM" },
            { id: "email", name: "Email" },
            { id: "crm", name: "CRM" },
          ],
        },
      }),
      item("games", { meta: { description: "", categories: [{ id: "gaming", name: "Gaming" }] } }),
      item("bare", { meta: undefined }),
    ]);

    expect(catalog.toolkits.map((toolkit) => toolkit.groups)).toEqual([
      ["sales", "communication"],
      ["other"],
      ["other"],
    ]);
  });

  it("replaces dashes and trims long descriptions at a word", () => {
    const long = `${"word ".repeat(40)}end`;
    const catalog = integrationsCatalog([
      item("dash", { meta: { description: `Benchmarks ${EM_DASH} pricing and latency` } }),
      item("long", { meta: { description: long } }),
    ]);
    const [dash, trimmed] = catalog.toolkits;

    expect(dash?.description).toBe("Benchmarks, pricing and latency");
    expect(trimmed?.description.endsWith("word…")).toBe(true);
    expect(trimmed?.description.length).toBeLessThanOrEqual(161);
  });

  it("rounds the count label down to the hundred", () => {
    const items = Array.from({ length: 1623 }, (_, index) => item(`toolkit${index}`));

    expect(integrationsCatalog(items).countLabel).toBe("1,600");
  });
});

describe("integrationsPageData", () => {
  const catalog = integrationsCatalog(
    Array.from({ length: 60 }, (_, index) =>
      item(`toolkit${index}`, {
        meta: {
          description: "",
          categories: [{ id: index < 10 ? "crm" : "email", name: "Category" }],
        },
      }),
    ),
  );
  const data = integrationsPageData(catalog);

  it("sends the first page of tiles and the full total", () => {
    expect(data.toolkits).toHaveLength(48);
    expect(data.total).toBe(60);
  });

  it("counts each group in the page's group order and skips empty groups", () => {
    expect(data.groups).toEqual([
      { id: "communication", count: 50 },
      { id: "sales", count: 10 },
    ]);
  });
});
