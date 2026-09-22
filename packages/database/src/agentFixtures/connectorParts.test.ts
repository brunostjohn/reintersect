import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  inertManageConnectionsPart,
  inertToolSchemasPart,
  multiExecutePart,
  searchToolsPart,
  workbenchPart,
} from "./connectorParts";

const MIGRATION_SQL = readFileSync(
  new URL(
    "../../prisma/migrations/20260921130000_connector_tool_parts/migration.sql",
    import.meta.url,
  ),
  "utf8",
);

const REPLACEMENTS = [...MIGRATION_SQL.matchAll(/'([^']+)', '([^']+)'/gu)].map(([, from, to]) => ({
  from: from ?? "",
  to: to ?? "",
}));

const applyForward = (text: string) =>
  REPLACEMENTS.reduce((current, { from, to }) => current.replaceAll(from, to), text);

const applyBackward = (text: string) =>
  REPLACEMENTS.reduce((current, { from, to }) => current.replaceAll(to, from), text);

const FIXTURE_PARTS = [
  searchToolsPart({ state: "output-available", subject: "many", ordinal: 1 }),
  workbenchPart({ state: "output-available", thought: "plain", ordinal: 1 }),
  multiExecutePart({ state: "output-available", spread: "spread", ordinal: 1 }),
  inertToolSchemasPart(1),
  inertManageConnectionsPart(1),
];

const CURRENT_MESSAGE = JSON.stringify(FIXTURE_PARTS);

describe("connector tool part migration", () => {
  it("rewrites all seven provider part types to product-neutral ones", () => {
    expect(REPLACEMENTS).toHaveLength(7);

    for (const { from, to } of REPLACEMENTS) {
      expect(from).toMatch(/^"tool-COMPOSIO_[A-Z_]+"$/u);
      expect(to).toMatch(/^"tool-[A-Za-z]+"$/u);
      expect(to.toLowerCase()).not.toContain("composio");
    }
  });

  it("restores every fixture part type from its stored provider name", () => {
    const legacy = applyBackward(CURRENT_MESSAGE);

    expect(legacy).toContain('"tool-COMPOSIO_SEARCH_TOOLS"');
    expect(legacy).toContain('"tool-COMPOSIO_REMOTE_WORKBENCH"');
    expect(legacy).toContain('"tool-COMPOSIO_MULTI_EXECUTE_TOOL"');
    expect(legacy).toContain('"tool-COMPOSIO_GET_TOOL_SCHEMAS"');
    expect(legacy).toContain('"tool-COMPOSIO_MANAGE_CONNECTIONS"');
    expect(JSON.parse(applyForward(legacy))).toEqual(FIXTURE_PARTS);
  });

  it("changes nothing in an already-migrated message", () => {
    expect(applyForward(CURRENT_MESSAGE)).toBe(CURRENT_MESSAGE);
  });

  it("only touches rows that still carry a provider part type", () => {
    expect(MIGRATION_SQL).toContain(`WHERE "message"::text LIKE '%"tool-COMPOSIO_%'`);
    expect(MIGRATION_SQL).not.toContain("schemaVersion");
    expect(MIGRATION_SQL).toContain("::jsonb");
  });
});
