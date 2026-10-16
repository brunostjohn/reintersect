import type { ConnectorToolHit } from "./catalogIndex";
import { describe, expect, it } from "@effect/vitest";
import { Array } from "effect";
import { composioToolDocument } from "./catalogDocuments";
import { catalogTool } from "./catalogTesting";
import { composeRelated, referencedSlugs } from "./searchRelated";

const hit = (slug: string, toolkit: string, description?: string): ConnectorToolHit =>
  composioToolDocument(catalogTool({ slug, toolkit, ...(description ? { description } : {}) }));

const slugsOf = (hits: ReadonlyArray<ConnectorToolHit>) => Array.map(hits, ({ slug }) => slug);

describe("referencedSlugs", () => {
  it("reads slugs and toolkit tool names a description points at", () => {
    expect(
      referencedSlugs(
        hit(
          "LINEAR_LIST_LINEAR_ISSUES",
          "linear",
          "Lists issues. Filter by state via LINEAR_RUN_QUERY_OR_MUTATION; use LINEAR_LIST_LINEAR_ISSUES again for paging.",
        ),
      ),
    ).toEqual(["LINEAR_RUN_QUERY_OR_MUTATION"]);
    expect(
      referencedSlugs(
        hit(
          "GRANOLA_MCP_GET_MEETINGS",
          "granola_mcp",
          "Use this with IDs from list_meetings. For open questions use query_granola_meetings.",
        ),
      ),
    ).toEqual(["GRANOLA_MCP_LIST_MEETINGS", "GRANOLA_MCP_QUERY_GRANOLA_MEETINGS"]);
  });

  it("only follows references inside the tool's own Composio toolkit", () => {
    const linear = hit(
      "LINEAR_GET_ISSUE",
      "linear",
      "Gets an issue. Post it with SLACK_SEND_MESSAGE or delete with GITHUB_DELETE_A_REPOSITORY.",
    );

    expect(referencedSlugs(linear)).toEqual([]);
    expect(
      referencedSlugs({
        ...linear,
        source: "mcp",
        description: "Use LINEAR_RUN_QUERY_OR_MUTATION for filters.",
      }),
    ).toEqual([]);
  });
});

describe("composeRelated", () => {
  const primary = [hit("LINEAR_A", "linear"), hit("LINEAR_B", "linear")];
  const rest = [
    hit("LINEAR_C", "linear"),
    hit("LINEAR_D", "linear"),
    hit("GITHUB_E", "github"),
    hit("LINEAR_F", "linear"),
    hit("LINEAR_G", "linear"),
  ];

  it("leads with referenced tools, keeps one slot for another toolkit, then fills in rank order", () => {
    expect(
      slugsOf(
        composeRelated({
          primary,
          rest,
          referenced: [
            hit("LINEAR_A", "linear"),
            hit("LINEAR_REF", "linear"),
            hit("LINEAR_C", "linear"),
          ],
          limit: 4,
        }),
      ),
    ).toEqual(["LINEAR_REF", "LINEAR_C", "GITHUB_E", "LINEAR_D"]);
  });

  it("falls back to rank order without references", () => {
    expect(slugsOf(composeRelated({ primary, rest, referenced: [], limit: 4 }))).toEqual([
      "GITHUB_E",
      "LINEAR_C",
      "LINEAR_D",
      "LINEAR_F",
    ]);
  });
});
