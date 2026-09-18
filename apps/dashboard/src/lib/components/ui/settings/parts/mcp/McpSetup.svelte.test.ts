import { cleanup, fireEvent, render, screen, within } from "@testing-library/svelte";
import { afterEach, describe, expect, it, vi } from "vitest";
import { MCP_CLIENTS, PLUGIN_HOSTS } from "$lib/components/ui/settings/parts/mcp/clients";
import McpSetup from "$lib/components/ui/settings/parts/mcp/McpSetup.svelte";

vi.mock("$lib/constants", () => ({ API_URL: "https://api.example.test" }));

const SERVER_URL = "https://api.example.test/mcp";

const openPanel = () => within(screen.getByRole("tabpanel"));

const renderPluginCard = () =>
  render(McpSetup, { clients: PLUGIN_HOSTS, initial: "claude-code", label: "Coding agents" });

const renderClientsCard = () =>
  render(McpSetup, { clients: MCP_CLIENTS, initial: "claude", label: "MCP clients" });

afterEach(cleanup);

describe("McpSetup", () => {
  it("offers a tab for every plugin host", () => {
    renderPluginCard();

    for (const label of ["Claude Code", "Codex", "Cursor", "OpenCode"]) {
      expect(screen.getByRole("tab", { name: label })).toBeDefined();
    }
  });

  it("offers a tab for every direct client", () => {
    renderClientsCard();

    for (const label of ["Claude", "ChatGPT", "Other"]) {
      expect(screen.getByRole("tab", { name: label })).toBeDefined();
    }
  });

  it("names its tab list after the card", () => {
    renderPluginCard();

    expect(screen.getByRole("tablist", { name: "Coding agents" })).toBeDefined();
  });

  it("opens on the initial host and shows its install command", () => {
    renderPluginCard();

    expect(openPanel().getByText(/claude plugin install reintersect@reintersect/)).toBeDefined();
    expect(openPanel().getByText("/reintersect:login")).toBeDefined();
  });

  it("opens on Claude and shows the live server URL", () => {
    renderClientsCard();

    expect(openPanel().getByText("Add a custom connector")).toBeDefined();
    expect(openPanel().getByText(SERVER_URL)).toBeDefined();
  });

  it("switches to the Codex instructions", async () => {
    renderPluginCard();

    await fireEvent.click(screen.getByRole("tab", { name: "Codex" }));

    expect(openPanel().getByText(/codex plugin add reintersect@reintersect/)).toBeDefined();
  });

  it("offers a copy control for each snippet on the open tab", () => {
    renderClientsCard();

    expect(openPanel().getByLabelText("Copy the server URL")).toBeDefined();
  });
});
