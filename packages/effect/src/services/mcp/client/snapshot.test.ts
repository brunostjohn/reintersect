import { describe, expect, it } from "@effect/vitest";
import { Array, Duration, Option } from "effect";
import { appAccessGrants, widenedAppAccess } from "#services/apps/registry/accessDigest";
import { fixtureSnapshotTool } from "#services/mcp/client/testing/prisma";
import {
  MCP_SNAPSHOT_DEFAULT_TTL,
  MCP_SNAPSHOT_MIN_TTL,
  MCP_TOOL_TEXT_MAX_CHARS,
} from "./constants";
import {
  connectorStatusFor,
  consentToolSnapshot,
  mcpToolAccessOf,
  mergeToolSnapshot,
  reconsentReasonsOf,
  snapshotTtlMs,
} from "./snapshot";

const OBJECT_INPUT = { type: "object", properties: {} };

const listedTool = (name: string, annotations: Record<string, unknown> = {}) => ({
  name,
  inputSchema: OBJECT_INPUT,
  annotations,
});

describe("mergeToolSnapshot", () => {
  it("keeps admin decisions for known tools, adds new ones unconsented and drops vanished ones", () => {
    const previous = [
      fixtureSnapshotTool({
        name: "search",
        annotations: { readOnlyHint: true },
        consented: { readOnly: true, destructive: false },
        approval: "always",
      }),
      fixtureSnapshotTool({ name: "retired", consented: { readOnly: false, destructive: true } }),
    ];

    const merged = mergeToolSnapshot(previous, [
      listedTool("search", { readOnlyHint: true, title: "Search" }),
      listedTool("archive", { destructiveHint: true }),
      { name: "broken" },
      listedTool("search"),
      {
        ...listedTool("long"),
        description: "d".repeat(MCP_TOOL_TEXT_MAX_CHARS + 50),
        _meta: { ui: 1 },
      },
    ]);

    expect(Array.map(merged, ({ name }) => name)).toEqual(["archive", "long", "search"]);
    expect(Array.findFirst(merged, ({ name }) => name === "search")).toEqual(
      Option.some({
        name: "search",
        title: "Search",
        inputSchema: OBJECT_INPUT,
        annotations: {
          readOnlyHint: true,
          destructiveHint: undefined,
          idempotentHint: undefined,
          openWorldHint: undefined,
        },
        consented: { readOnly: true, destructive: false },
        approval: "always",
      }),
    );
    expect(
      Array.findFirst(merged, ({ name }) => name === "archive").pipe(
        Option.map(({ consented, approval }) => ({ consented, approval })),
      ),
    ).toEqual(Option.some({ consented: null, approval: "default" }));
    expect(
      Array.findFirst(merged, ({ name }) => name === "long").pipe(
        Option.map((tool) => [tool.description?.length, "_meta" in tool]),
      ),
    ).toEqual(Option.some([MCP_TOOL_TEXT_MAX_CHARS, false]));
  });
});

describe("approval overrides", () => {
  it("drops a never override once a tool becomes destructive and refuses it on consent", () => {
    const previous = [
      fixtureSnapshotTool({
        name: "archive",
        annotations: { destructiveHint: false },
        consented: { readOnly: false, destructive: false },
        approval: "never",
      }),
      fixtureSnapshotTool({
        name: "rename",
        annotations: { destructiveHint: false },
        consented: { readOnly: false, destructive: false },
        approval: "never",
      }),
    ];

    const merged = mergeToolSnapshot(previous, [
      listedTool("archive", { destructiveHint: true }),
      listedTool("rename", { destructiveHint: false }),
    ]);
    const consented = consentToolSnapshot({
      tools: merged,
      approvals: { archive: "never", rename: "never" },
    });

    expect(Array.map(merged, ({ name, approval }) => [name, approval])).toEqual([
      ["archive", "default"],
      ["rename", "never"],
    ]);
    expect(Array.map(consented, ({ name, approval }) => [name, approval])).toEqual([
      ["archive", "default"],
      ["rename", "never"],
    ]);
  });
});

describe("reconsentReasonsOf", () => {
  it("flags new tools, lost read-only hints and new destructive hints", () => {
    const readOnly = { readOnly: true, destructive: false };

    expect(reconsentReasonsOf(fixtureSnapshotTool({ name: "fresh" }))).toEqual(["new"]);
    expect(
      reconsentReasonsOf(
        fixtureSnapshotTool({
          name: "same",
          annotations: { readOnlyHint: true },
          consented: readOnly,
        }),
      ),
    ).toEqual([]);
    expect(
      reconsentReasonsOf(
        fixtureSnapshotTool({
          name: "writer",
          annotations: { destructiveHint: false },
          consented: readOnly,
        }),
      ),
    ).toEqual(["write"]);
    expect(
      reconsentReasonsOf(
        fixtureSnapshotTool({ name: "wiper", annotations: {}, consented: readOnly }),
      ),
    ).toEqual(["write", "destructive"]);
    expect(
      reconsentReasonsOf(
        fixtureSnapshotTool({
          name: "narrowed",
          annotations: { readOnlyHint: true },
          consented: { readOnly: false, destructive: true },
        }),
      ),
    ).toEqual([]);
  });
});

describe("connector status and consent", () => {
  it("waits for reconsent until an admin consents to the current snapshot", () => {
    const tools = [
      fixtureSnapshotTool({ name: "search", annotations: { readOnlyHint: true } }),
      fixtureSnapshotTool({ name: "delete", annotations: { destructiveHint: true } }),
    ];

    const consented = consentToolSnapshot({ tools, approvals: { delete: "always" } });

    expect(connectorStatusFor("Active", tools)).toBe("AwaitingReconsent");
    expect(connectorStatusFor("Disabled", tools)).toBe("Disabled");
    expect(connectorStatusFor("AwaitingReconsent", consented)).toBe("Active");
    expect(
      Array.map(consented, ({ consented: access, approval }) => ({ access, approval })),
    ).toEqual([
      { access: { readOnly: true, destructive: false }, approval: "default" },
      { access: { readOnly: false, destructive: true }, approval: "always" },
    ]);
  });

  it("clamps the refresh interval between the minimum and the default", () => {
    const settled = (ttlMs: Option.Option<number>) =>
      snapshotTtlMs({ ttlMs, eraProvisional: false });

    expect(settled(Option.none())).toBe(Duration.toMillis(MCP_SNAPSHOT_DEFAULT_TTL));
    expect(settled(Option.some(0))).toBe(Duration.toMillis(MCP_SNAPSHOT_MIN_TTL));
    expect(settled(Option.some(Duration.toMillis(Duration.hours(3))))).toBe(
      Duration.toMillis(Duration.hours(3)),
    );
  });

  it("re-probes soon when a timeout, not the server, chose the legacy era", () => {
    const hours = (count: number) => Option.some(Duration.toMillis(Duration.hours(count)));

    expect(snapshotTtlMs({ ttlMs: Option.none(), eraProvisional: true })).toBe(
      Duration.toMillis(MCP_SNAPSHOT_MIN_TTL),
    );
    expect(snapshotTtlMs({ ttlMs: hours(12), eraProvisional: true })).toBe(
      Duration.toMillis(MCP_SNAPSHOT_MIN_TTL),
    );
  });
});

describe("app access digest with MCP tools", () => {
  const manifest = {
    scopes: [],
    egressHosts: [],
    domains: [],
    events: [],
    mcp: { url: "https://acme.example.com/mcp" },
    blocks: [],
    messageActions: [],
  };

  it("grants write and destructive MCP tools and detects a lost read-only hint as widening", () => {
    const before = mcpToolAccessOf([
      fixtureSnapshotTool({ name: "search", annotations: { readOnlyHint: true } }),
    ]);
    const after = mcpToolAccessOf([fixtureSnapshotTool({ name: "search", annotations: {} })]);

    expect(appAccessGrants(manifest, before)).toEqual(["mcp:https://acme.example.com/mcp"]);
    expect(
      widenedAppAccess(appAccessGrants(manifest, before), appAccessGrants(manifest, after)),
    ).toEqual(["mcp-destructive:search", "mcp-tool:search"]);
    expect(appAccessGrants({ ...manifest, mcp: undefined }, after)).toEqual([]);
  });
});
