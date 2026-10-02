import { cleanup, render, screen } from "@testing-library/svelte";
import { afterEach, describe, expect, it } from "vitest";
import AgentKindChip from "./AgentKindChip.svelte";

afterEach(cleanup);

describe("AgentKindChip", () => {
  it("renders nothing for a Reintersect conversation", () => {
    const { container } = render(AgentKindChip, { agent: "reintersect" });

    expect(container.querySelector("[data-agent-kind]")).toBeNull();
    expect(container.textContent?.trim()).toBe("");
  });

  it.each([
    ["claudeCode", "Claude Code", "Claude icon"],
    ["codex", "Codex", "OpenAI icon"],
  ] as const)("names %s with its mark", (agent, name, mark) => {
    render(AgentKindChip, { agent });

    expect(screen.getByText(name)).toBeTruthy();
    expect(screen.getByTitle(mark).closest("[aria-hidden='true']")).not.toBeNull();
  });

  it("keeps the name for screen readers when it collapses to the mark", () => {
    render(AgentKindChip, { agent: "codex", collapsible: true });

    expect(screen.getByText("Codex").classList.contains("sr-only")).toBe(true);
  });
});
