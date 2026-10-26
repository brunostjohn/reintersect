import type { AppAccessListing } from "$lib/components/apps/types";
import { m } from "@reintersect/copy/messages";
import { describe, expect, it } from "vitest";
import { publishAccessSummary } from "./activityPublishRequest";

const EMPTY: AppAccessListing = {
  scopes: [],
  events: [],
  egressHosts: [],
  domains: [],
  mcpUrl: null,
  blocks: [],
  actions: [],
  references: [],
  messageActions: [],
};

describe("publishAccessSummary", () => {
  it("names an MCP server, so a request for one alone is never blank", () => {
    expect(publishAccessSummary({ ...EMPTY, mcpUrl: "https://hubble.dev/mcp" })).toBe(
      m.activity_publish_part_mcp(),
    );
    expect(
      publishAccessSummary({
        ...EMPTY,
        domains: [{ domain: "hubble.dev" }],
        mcpUrl: "https://hubble.dev/mcp",
      }),
    ).toBe(
      [m.activity_publish_part_domains({ count: 1 }), m.activity_publish_part_mcp()].join(" · "),
    );
  });
});
