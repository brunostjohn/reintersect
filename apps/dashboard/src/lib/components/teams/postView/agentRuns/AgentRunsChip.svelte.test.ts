import { cleanup, render, screen } from "@testing-library/svelte";
import { afterEach, describe, expect, it } from "vitest";
import AgentRunsChip from "./AgentRunsChip.svelte";

afterEach(() => cleanup());

describe("AgentRunsChip", () => {
  it("names the agents next to the count", () => {
    render(AgentRunsChip, { count: 2 });

    expect(screen.getByText("2 agents")).not.toBeNull();
  });

  it("uses the singular noun for one run", () => {
    render(AgentRunsChip, { count: 1 });

    expect(screen.getByText("1 agent")).not.toBeNull();
  });

  it("caps the count once the leg limit is reached", () => {
    render(AgentRunsChip, { count: 10 });

    expect(screen.getByText("9+ agents")).not.toBeNull();
  });
});
