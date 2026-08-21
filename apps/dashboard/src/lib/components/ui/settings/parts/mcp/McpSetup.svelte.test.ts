import { cleanup, fireEvent, render, screen, within } from "@testing-library/svelte";
import { afterEach, describe, expect, it, vi } from "vitest";
import McpSetup from "$lib/components/ui/settings/parts/mcp/McpSetup.svelte";

vi.mock("$lib/constants", () => ({ API_URL: "https://api.example.test" }));

const SERVER_URL = "https://api.example.test/mcp";

const openPanel = () => within(screen.getByRole("tabpanel"));

afterEach(cleanup);

describe("McpSetup", () => {
  it("offers a tab for every supported client", () => {
    render(McpSetup);

    for (const label of ["Claude", "Claude Code", "Cursor", "ChatGPT", "Other"]) {
      expect(screen.getByRole("tab", { name: label })).toBeDefined();
    }
  });

  it("opens on Claude and shows the live server URL", () => {
    render(McpSetup);

    expect(openPanel().getByText("Add a custom connector")).toBeDefined();
    expect(openPanel().getByText(SERVER_URL)).toBeDefined();
  });

  it("switches to the Claude Code instructions", async () => {
    render(McpSetup);

    await fireEvent.click(screen.getByRole("tab", { name: "Claude Code" }));

    expect(
      openPanel().getByText(`claude mcp add --transport http reintersect ${SERVER_URL}`),
    ).toBeDefined();
  });

  it("offers a copy control for each snippet on the open tab", () => {
    render(McpSetup);

    expect(openPanel().getByLabelText("Copy the server URL")).toBeDefined();
  });
});
