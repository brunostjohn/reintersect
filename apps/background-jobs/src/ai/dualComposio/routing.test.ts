import { Schema } from "effect";
import { describe, expect, it } from "vitest";
import { SearchResultSchema, SearchStatusEntrySchema } from "#ai/schema";
import {
  annotateSearchResult,
  buildToolkitAuthTypes,
  routeMultiExecute,
  stripItemAuth,
} from "./routing";

const connected = (slug: string) => ({
  name: slug,
  slug,
  isNoAuth: false,
  connection: { isActive: true },
});

const AUTH_TYPES = buildToolkitAuthTypes(
  [connected("github"), connected("notion")],
  [connected("github"), connected("posthog")],
);

describe("buildToolkitAuthTypes", () => {
  it("classifies personal, workspace, and dual connections", () => {
    expect(AUTH_TYPES.get("github")).toBe("both");
    expect(AUTH_TYPES.get("notion")).toBe("user");
    expect(AUTH_TYPES.get("posthog")).toBe("workspace");
  });

  it("ignores inactive and no-auth toolkits", () => {
    const map = buildToolkitAuthTypes(
      [
        { name: "Weather", slug: "weather", isNoAuth: true, connection: { isActive: true } },
        { name: "Linear", slug: "linear", isNoAuth: false, connection: { isActive: false } },
      ],
      [],
    );

    expect(map.size).toBe(0);
  });
});

describe("routeMultiExecute toolkit matching", () => {
  it("matches the longest known toolkit prefix", () => {
    const map = buildToolkitAuthTypes([connected("google")], [connected("googlesheets")]);

    const route = routeMultiExecute([{ tool_slug: "GOOGLESHEETS_APPEND_ROW", arguments: {} }], map);

    expect(route).toStrictEqual({ kind: "workspace" });
  });
});

describe("routeMultiExecute", () => {
  it("routes workspace-only toolkits to the workspace session without an auth arg", () => {
    const route = routeMultiExecute(
      [{ tool_slug: "POSTHOG_LIST_INSIGHTS", arguments: {} }],
      AUTH_TYPES,
    );

    expect(route).toStrictEqual({ kind: "workspace" });
  });

  it("routes unknown and personal toolkits to the personal session", () => {
    const route = routeMultiExecute(
      [
        { tool_slug: "NOTION_SEARCH", arguments: {} },
        { tool_slug: "SOMETHING_ELSE", arguments: {} },
      ],
      AUTH_TYPES,
    );

    expect(route).toStrictEqual({ kind: "personal" });
  });

  it("rejects a dual-connected toolkit when no auth is supplied", () => {
    const route = routeMultiExecute([{ tool_slug: "GITHUB_CREATE_ISSUE" }], AUTH_TYPES);

    expect(route.kind).toBe("reject");
    expect(route.kind === "reject" ? route.message : "").toContain(
      'auth: "user" or auth: "workspace"',
    );
  });

  it("honours an explicit auth on a dual-connected toolkit", () => {
    expect(
      routeMultiExecute([{ tool_slug: "GITHUB_CREATE_ISSUE", auth: "workspace" }], AUTH_TYPES),
    ).toStrictEqual({ kind: "workspace" });
    expect(
      routeMultiExecute([{ tool_slug: "GITHUB_CREATE_ISSUE", auth: "user" }], AUTH_TYPES),
    ).toStrictEqual({ kind: "personal" });
  });

  it("rejects auth workspace for a toolkit with no workspace connection", () => {
    const route = routeMultiExecute(
      [{ tool_slug: "NOTION_SEARCH", auth: "workspace" }],
      AUTH_TYPES,
    );

    expect(route.kind).toBe("reject");
  });

  it("rejects calls that mix personal and workspace targets", () => {
    const route = routeMultiExecute(
      [{ tool_slug: "NOTION_SEARCH" }, { tool_slug: "POSTHOG_LIST_INSIGHTS" }],
      AUTH_TYPES,
    );

    expect(route.kind).toBe("reject");
    expect(route.kind === "reject" ? route.message : "").toContain("Split it");
  });

  it("rejects an invalid auth value before anything executes", () => {
    const route = routeMultiExecute([{ tool_slug: "NOTION_SEARCH", auth: "org" }], AUTH_TYPES);

    expect(route.kind).toBe("reject");
  });
});

describe("stripItemAuth", () => {
  it("removes only the auth key", () => {
    expect(stripItemAuth([{ tool_slug: "A", auth: "user", arguments: { x: 1 } }])).toStrictEqual([
      { tool_slug: "A", arguments: { x: 1 } },
    ]);
  });
});

describe("annotateSearchResult", () => {
  const searchResult = {
    successful: true,
    error: null,
    data: {
      toolkit_connection_statuses: [
        {
          toolkit: "github",
          has_active_connection: true,
          status_message: "Connected.",
        },
        {
          toolkit: "posthog",
          has_active_connection: false,
          status_message: "Not connected.",
        },
        {
          toolkit: "slack",
          has_active_connection: false,
          status_message: "Not connected.",
        },
        {
          toolkit: "composio_search",
          has_active_connection: false,
          status_message: "Ready.",
        },
      ],
      next_steps_guidance: [],
    },
  };

  const decodeSearchResult = Schema.decodeUnknownSync(SearchResultSchema);
  const decodeStatusEntry = Schema.decodeUnknownSync(SearchStatusEntrySchema);

  it("marks workspace-only toolkits connected and explains the auth arg", () => {
    const annotated = decodeSearchResult(annotateSearchResult(searchResult, AUTH_TYPES));

    const [github, posthog, slack, webSearch] = annotated.data.toolkit_connection_statuses.map(
      (entry) => decodeStatusEntry(entry),
    );

    expect(github?.auth_type).toBe("both");
    expect(String(github?.status_message)).toContain('auth: "user" or auth: "workspace"');
    expect(posthog?.auth_type).toBe("workspace");
    expect(posthog?.has_active_connection).toBe(true);
    expect(slack?.auth_type).toBeUndefined();
    expect(webSearch?.toolkit).toBe("web_search");
    expect(webSearch?.auth_type).toBeUndefined();
  });

  it("uses the public web-search slug in connected status guidance", () => {
    const authTypes = new Map([["composio_search", "workspace" as const]]);
    const annotated = decodeSearchResult(annotateSearchResult(searchResult, authTypes));
    const webSearch = decodeStatusEntry(annotated.data.toolkit_connection_statuses[3]);

    expect(webSearch?.toolkit).toBe("web_search");
    expect(webSearch?.status_message).toContain('"web_search"');
    expect(webSearch?.status_message).not.toMatch(/composio/iu);
  });

  it("returns non-search shapes untouched", () => {
    expect(annotateSearchResult(null, AUTH_TYPES)).toBeNull();
    expect(annotateSearchResult({ data: null }, AUTH_TYPES)).toStrictEqual({ data: null });
  });
});
