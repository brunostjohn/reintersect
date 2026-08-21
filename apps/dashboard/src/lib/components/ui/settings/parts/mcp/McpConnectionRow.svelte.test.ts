import type { McpConnectionRow } from "$lib/components/ui/settings/parts/mcp/types";
import { cleanup, fireEvent, render, screen } from "@testing-library/svelte";
import { afterEach, describe, expect, it, vi } from "vitest";
import McpConnectionRowItem from "$lib/components/ui/settings/parts/mcp/McpConnectionRow.svelte";

const row = (overrides: Partial<McpConnectionRow> = {}): McpConnectionRow => ({
  clientId: "client_claude",
  name: "Claude Code",
  client: "claude-code",
  logo: null,
  version: "2.1.4",
  connectedAt: new Date(Date.now() - 4 * 60 * 60 * 1000),
  lastUsedAt: new Date(Date.now() - 2 * 60 * 60 * 1000),
  needsReconnect: false,
  ...overrides,
});

const openMenu = async () => {
  const trigger = screen.getByRole("button", { name: "Actions for Claude Code" });

  await fireEvent.pointerDown(trigger, { pointerType: "mouse", button: 0 });
  await fireEvent.pointerUp(trigger, { pointerType: "mouse", button: 0 });
  await fireEvent.click(trigger);
};

afterEach(cleanup);

describe("McpConnectionRow", () => {
  it("leads with last use once the client has called a tool", () => {
    render(McpConnectionRowItem, { row: row(), onDisconnect: vi.fn() });

    expect(screen.getByText("Last used 2 hours ago")).toBeDefined();
  });

  it("falls back to the connection date for a client that has never called a tool", () => {
    render(McpConnectionRowItem, { row: row({ lastUsedAt: null }), onDisconnect: vi.fn() });

    expect(screen.getByText(/^Connected [^·]+$/)).toBeDefined();
  });

  it("shows the version beside the name rather than repeating the name", () => {
    render(McpConnectionRowItem, { row: row(), onDisconnect: vi.fn() });

    expect(screen.getByText("2.1.4")).toBeDefined();
    expect(screen.getAllByText("Claude Code", { selector: "span" })).toHaveLength(1);
  });

  it("omits the version when the client reported none", () => {
    render(McpConnectionRowItem, { row: row({ version: null }), onDisconnect: vi.fn() });

    expect(screen.queryByText("2.1.4")).toBeNull();
  });

  it("hands the row back when disconnect is chosen", async () => {
    const onDisconnect = vi.fn();
    const target = row();

    render(McpConnectionRowItem, { row: target, onDisconnect });

    await openMenu();
    await fireEvent.click(screen.getByText("Disconnect"));

    expect(onDisconnect).toHaveBeenCalledWith(target);
  });
});
