import type { Connection } from "@reintersect/backend/schema";
import { Option } from "effect";
import { describe, expect, it } from "vitest";
import {
  proactiveReadEnabled,
  proactiveReadTarget,
} from "$lib/components/ui/settings/parts/connections/proactiveReads";

const connection = (overrides: Record<string, unknown> = {}) =>
  ({
    id: "acc_gmail",
    toolkitSlug: "gmail",
    toolkitName: "Gmail",
    status: "ACTIVE",
    statusReason: null,
    isDisabled: false,
    createdAt: "2026-10-01T09:00:00.000Z",
    ...overrides,
  }) as Connection;

describe("proactiveReadTarget", () => {
  it("keys a Composio app by its toolkit slug", () => {
    expect(proactiveReadTarget(connection())).toStrictEqual(
      Option.some({ source: "composio", key: "gmail" }),
    );
  });

  it("keys a GitHub or Linear connection by its provider slug", () => {
    expect(
      proactiveReadTarget(connection({ ownedProvider: "Github", toolkitSlug: "github" })),
    ).toStrictEqual(Option.some({ source: "integration", key: "github" }));
  });

  it("keys an MCP connection by its connector", () => {
    expect(
      proactiveReadTarget(
        connection({ mcpConnectorId: "connector-granola", toolkitSlug: "granola" }),
      ),
    ).toStrictEqual(Option.some({ source: "mcp", key: "connector-granola" }));
  });

  it("offers no switch on a workspace connection", () => {
    expect(proactiveReadTarget(connection({ scope: "workspace" }))).toStrictEqual(Option.none());
    expect(
      proactiveReadTarget(connection({ workspaceProvider: "Linear", toolkitSlug: "linear" })),
    ).toStrictEqual(Option.none());
  });
});

describe("proactiveReadEnabled", () => {
  const target = { source: "composio" as const, key: "gmail" };

  it("is on only for an enabled grant on the same source and key", () => {
    expect(
      proactiveReadEnabled([{ source: "composio", key: "gmail", enabled: true }], target),
    ).toBe(true);
    expect(
      proactiveReadEnabled([{ source: "composio", key: "gmail", enabled: false }], target),
    ).toBe(false);
    expect(proactiveReadEnabled([{ source: "mcp", key: "gmail", enabled: true }], target)).toBe(
      false,
    );
    expect(proactiveReadEnabled([], target)).toBe(false);
  });
});
