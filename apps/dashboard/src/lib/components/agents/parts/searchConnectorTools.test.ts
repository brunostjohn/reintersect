import { Option } from "effect";
import { describe, expect, it } from "vitest";
import { STORY_EXECUTE_CONNECTORS } from "./connectorItemFixtures";
import { toolkitTargetsOf, toolSearchViewOf } from "./searchConnectorTools";
import {
  STORY_SEARCH_NOTHING_OUTPUT,
  STORY_SEARCH_OLD_OUTPUT,
  STORY_SEARCH_OUTPUT,
} from "./searchConnectorToolsFixtures";

const toolkitName = (toolkit: string) => `${toolkit} name`;

describe("toolSearchViewOf", () => {
  it("reads the use cases, toolkits, suggestions and unhealthy connections", () => {
    expect(Option.getOrThrow(toolSearchViewOf(STORY_SEARCH_OUTPUT))).toEqual({
      queries: [
        { index: 0, useCase: "send the launch notes to the team", toolkits: ["gmail", "slack"] },
        { index: 1, useCase: "find the launch checklist page", toolkits: ["notion", "linear"] },
        { index: 2, useCase: "book a meeting room for Friday", toolkits: [] },
      ],
      suggestions: [
        { toolkit: "googlecalendar", source: "composio", name: "Google Calendar" },
        { toolkit: "deploys", source: "mcp", name: "Acme Deploys" },
      ],
      unhealthy: [{ toolkit: "linear", source: "composio", authType: "user" }],
    });
  });

  it("leaves an old search output alone so it renders as before", () => {
    expect(Option.isNone(toolSearchViewOf(STORY_SEARCH_OLD_OUTPUT))).toBe(true);
    expect(Option.isNone(toolSearchViewOf(undefined))).toBe(true);
    expect(Option.isNone(toolSearchViewOf("Search failed."))).toBe(true);
  });

  it("keeps a use case that found nothing", () => {
    expect(Option.getOrThrow(toolSearchViewOf(STORY_SEARCH_NOTHING_OUTPUT)).queries).toEqual([
      { index: 0, useCase: "book a meeting room for Friday", toolkits: [] },
    ]);
  });

  it("drops entries it can't read instead of the whole search", () => {
    const view = toolSearchViewOf({
      data: {
        results: [{ index: 0, use_case: "plan the offsite", toolkits: [] }, { use_case: 4 }],
        connect_suggestions: [
          { toolkit: "slack" },
          { toolkit: "notion", source: "composio", name: "Notion" },
        ],
      },
    });

    expect(Option.getOrThrow(view)).toEqual({
      queries: [{ index: 0, useCase: "plan the offsite", toolkits: [] }],
      suggestions: [{ toolkit: "notion", source: "composio", name: "Notion" }],
      unhealthy: [],
    });
  });
});

describe("toolkitTargetsOf", () => {
  it("lists suggestions then reconnects, sending workspace connectors to MCP", () => {
    const view = Option.getOrThrow(toolSearchViewOf(STORY_SEARCH_OUTPUT));
    const targets = toolkitTargetsOf({ view, connectors: STORY_EXECUTE_CONNECTORS, toolkitName });

    expect(
      targets.map(({ kind, toolkit, name, connector }) => ({
        kind,
        toolkit,
        name,
        connectorId: connector?.connectorId,
      })),
    ).toEqual([
      {
        kind: "suggestion",
        toolkit: "googlecalendar",
        name: "Google Calendar",
        connectorId: undefined,
      },
      {
        kind: "suggestion",
        toolkit: "deploys",
        name: "Acme Deploys",
        connectorId: "connector-deploys",
      },
      { kind: "unhealthy", toolkit: "linear", name: "linear name", connectorId: undefined },
    ]);
  });
});

describe("toolkitTargetsOf by source", () => {
  it("connects a catalog app through the catalog even when an MCP connector shares its slug", () => {
    const view = Option.getOrThrow(
      toolSearchViewOf({
        data: {
          connect_suggestions: [
            { toolkit: "notion", source: "composio", name: "Notion", reason: "" },
            { toolkit: "gone", source: "mcp", name: "Gone", reason: "" },
          ],
        },
      }),
    );
    const targets = toolkitTargetsOf({ view, connectors: STORY_EXECUTE_CONNECTORS, toolkitName });

    expect(targets.map(({ toolkit, connector }) => ({ toolkit, connector }))).toEqual([
      { toolkit: "notion", connector: undefined },
    ]);
  });
});
