import { m } from "@reintersect/copy/messages";
import { cleanup, render, screen } from "@testing-library/svelte";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import AgentReplyRunBlockStoryHost from "./AgentReplyRunBlockStoryHost.svelte";
import {
  RUN_STORY_ID,
  RUN_STORY_LONG_OUTCOME,
  RUN_STORY_OUTCOME,
  RUN_STORY_PARTNER_NAME,
  RUN_STORY_PROGRESS,
  RUN_STORY_QUESTION,
  RUN_STORY_REQUESTER_NAME,
} from "./runStoryFixtures";

const watch = vi.hoisted(() => ({
  calls: 0,
  ongoingStreamId: undefined as (() => string | null) | undefined,
}));

vi.mock("$app/paths", () => ({ resolve: (path: string) => path }));
vi.mock("$lib/components/teams/postView/agentRuns/runStreamWatcher.svelte", () => ({
  useRunStreamWatch: (inputs: { ongoingStreamId: () => string | null }) => {
    watch.calls += 1;
    watch.ongoingStreamId = inputs.ongoingStreamId;

    return {
      message: undefined,
      chat: undefined,
      attempts: 0,
      stopReading: async () => undefined,
    };
  },
}));
vi.mock("$lib/components/agents/parts/useToolProviders.svelte", () => ({
  useToolProviders: () => ({ ready: false, providers: [], entries: [] }),
}));
vi.mock("$lib/components/agents/parts/useToolkitNames.svelte", () => ({
  useToolkitNames: () => ({ names: [], connectedNames: [], nameFor: () => undefined }),
}));
vi.mock("$lib/components/agents/hooks/useGenerationControl.svelte", () => ({
  useGenerationControl: () => ({
    isGenerating: false,
    isPending: false,
    isStopping: false,
    stop: vi.fn(),
  }),
}));

const runHref = `/agents/${RUN_STORY_ID}`;

const runCard = () => screen.findByRole("link");

const activeBeam = () => document.querySelector("[data-beam][data-active]");

beforeEach(() => {
  watch.calls = 0;
  watch.ongoingStreamId = undefined;
});

afterEach(cleanup);

describe("AgentReplyRunBlock", () => {
  it("shows a card-shaped skeleton while the run loads", async () => {
    render(AgentReplyRunBlockStoryHost, { state: "loading" });

    const skeleton = await screen.findByRole("status", {
      name: m.circles_agent_run_block_loading(),
    });

    expect(skeleton.classList.contains("border")).toBe(true);
    expect(skeleton.classList.contains("rounded-lg")).toBe(true);
    expect(screen.queryByRole("link")).toBeNull();
  });

  it("shows one muted row when the run cannot be loaded", async () => {
    render(AgentReplyRunBlockStoryHost, { state: "error" });

    expect(await screen.findByText(m.circles_agent_run_block_error())).toBeTruthy();
    expect(screen.queryByRole("link")).toBeNull();
  });

  it("shows no card and no link when the run is unavailable", async () => {
    render(AgentReplyRunBlockStoryHost, { state: "unavailable" });

    expect(
      await screen.findByText(m.circles_agent_run_block_unavailable({ noun: "agent" })),
    ).toBeTruthy();
    expect(screen.queryByRole("link")).toBeNull();
  });

  it("shows the unavailable row when the run's conversation cannot be read", async () => {
    render(AgentReplyRunBlockStoryHost, { state: "postUnavailable" });

    expect(
      await screen.findByText(m.circles_agent_run_block_unavailable({ noun: "agent" })),
    ).toBeTruthy();
    expect(screen.queryByRole("link")).toBeNull();
  });

  it("renders the shared execute card as the only link to the run", async () => {
    render(AgentReplyRunBlockStoryHost, { state: "settled" });

    const card = await runCard();

    expect(card.getAttribute("href")).toBe(runHref);
    expect(card.getAttribute("title")).toBe(`${RUN_STORY_REQUESTER_NAME} · Opus 5.5`);
    expect(card.getAttribute("data-run-phase")).toBe("settled");
    expect(card.textContent).toContain(RUN_STORY_REQUESTER_NAME);
    expect(screen.getAllByRole("link")).toStrictEqual([card]);
    expect(
      screen.getByRole("button", {
        name: m.circles_run_actions_menu_label({ nounTitle: "Agent" }),
      }),
    ).toBeTruthy();
  });

  it("shows the starting line for a queued run", async () => {
    render(AgentReplyRunBlockStoryHost, { state: "queued" });

    await runCard();

    expect(screen.getByRole("status").textContent).toContain(m.circles_run_starting());
  });

  it("shimmers the live line while the run is running", async () => {
    render(AgentReplyRunBlockStoryHost, { state: "running", live: false });

    await runCard();

    const status = screen.getByRole("status");

    expect(status.textContent).toContain(RUN_STORY_PROGRESS);
    expect(status.querySelector(".shimmer")).not.toBeNull();
  });

  it("leaves the running row unpainted on the reply surface", async () => {
    render(AgentReplyRunBlockStoryHost, { state: "running", live: false });

    const card = await runCard();

    expect(card.getAttribute("data-run-phase")).toBe("running");
    expect(document.querySelector("[data-run-row]")?.classList.contains("bg-card")).toBe(false);
  });

  it("shows the question for a run awaiting input", async () => {
    render(AgentReplyRunBlockStoryHost, { state: "awaiting" });

    await runCard();

    const status = screen.getByRole("status");

    expect(status.textContent).toContain(RUN_STORY_QUESTION);
    expect(status.querySelector(".shimmer")).toBeNull();
  });

  it("shows the outcome sentence once the run settles", async () => {
    render(AgentReplyRunBlockStoryHost, { state: "settled" });

    await runCard();

    expect(screen.getByRole("status").textContent).toContain(RUN_STORY_OUTCOME);
  });

  it("paints the state line with the reply surface fill", async () => {
    render(AgentReplyRunBlockStoryHost, { state: "settled" });

    await runCard();

    const stateLine = screen.getByRole("status");

    expect(stateLine.classList.contains("bg-muted/75")).toBe(true);
    expect(stateLine.classList.contains("bg-muted/50")).toBe(false);
  });

  it("shows a long outcome on the card's state line", async () => {
    render(AgentReplyRunBlockStoryHost, { state: "longOutcome" });

    await runCard();

    expect(screen.getByRole("status").textContent).toContain(RUN_STORY_LONG_OUTCOME);
  });

  it("announces a failed run as an alert", async () => {
    render(AgentReplyRunBlockStoryHost, { state: "failed" });

    await runCard();

    expect(screen.getByRole("alert").textContent).toMatch(/Failed/);
    expect(screen.queryByRole("status")).toBeNull();
  });
});

describe("AgentReplyRunBlock for a run started from a direct message", () => {
  it("renders the same card with no conversation or circle behind it", async () => {
    render(AgentReplyRunBlockStoryHost, { state: "settled", origin: "direct" });

    const card = await runCard();

    expect(card.getAttribute("href")).toBe(runHref);
    expect(card.getAttribute("data-run-phase")).toBe("settled");
    expect(card.textContent).toContain(RUN_STORY_REQUESTER_NAME);
    expect(screen.getByRole("status").textContent).toContain(RUN_STORY_OUTCOME);
    expect(screen.getAllByRole("link")).toStrictEqual([card]);
    expect(
      screen.getByRole("button", {
        name: m.circles_run_actions_menu_label({ nounTitle: "Agent" }),
      }),
    ).toBeTruthy();
  });

  it("shows the other person the run with the name of whoever asked", async () => {
    render(AgentReplyRunBlockStoryHost, { state: "awaiting", origin: "direct", asker: "partner" });

    const card = await runCard();

    expect(card.textContent).toContain(RUN_STORY_PARTNER_NAME);
    expect(screen.getByRole("status").textContent).toContain(RUN_STORY_QUESTION);
  });

  it("follows the run while it works and announces a failure", async () => {
    const { rerender } = render(AgentReplyRunBlockStoryHost, {
      state: "running",
      origin: "direct",
      live: false,
    });

    await runCard();

    expect(screen.getByRole("status").textContent).toContain(RUN_STORY_PROGRESS);

    await rerender({ state: "failed", origin: "direct", live: false });

    expect(screen.getByRole("alert").textContent).toMatch(/Failed/);
  });

  it("shows the unavailable row once the run is gone or was never shared with the viewer", async () => {
    render(AgentReplyRunBlockStoryHost, { state: "unavailable", origin: "direct" });

    expect(
      await screen.findByText(m.circles_agent_run_block_unavailable({ noun: "agent" })),
    ).toBeTruthy();
    expect(screen.queryByRole("link")).toBeNull();
  });
});

describe("AgentReplyRunBlock liveness", () => {
  it("starts no stream watcher and no beam while the block is not live", async () => {
    render(AgentReplyRunBlockStoryHost, { state: "running", live: false });

    await runCard();

    expect(watch.calls).toBe(1);
    expect(watch.ongoingStreamId?.()).toBeNull();
    expect(activeBeam()).toBeNull();
  });

  it("attaches the stream watcher and the beam when the block turns live without replacing the card", async () => {
    const { rerender } = render(AgentReplyRunBlockStoryHost, { state: "running", live: false });
    const staticCard = await runCard();

    await rerender({ state: "running", live: true });

    expect(watch.ongoingStreamId?.()).toBe("agentreplyrunstorystream");
    expect(watch.calls).toBe(1);
    expect(activeBeam()).not.toBeNull();
    expect(screen.getByRole("link")).toBe(staticCard);
  });
});

describe("AgentReplyRunBlock structure", () => {
  it("keeps the outer root when the row arrives after loading", async () => {
    const { rerender } = render(AgentReplyRunBlockStoryHost, { state: "loading" });
    const loading = await screen.findByRole("status", {
      name: m.circles_agent_run_block_loading(),
    });
    const outerRoot = loading.parentElement;

    await rerender({ state: "settled" });

    const card = await runCard();

    expect(outerRoot).not.toBeNull();
    expect(outerRoot?.contains(card)).toBe(true);
    expect(outerRoot?.isConnected).toBe(true);
  });

  it("keeps the card mounted while the same run progresses", async () => {
    const { rerender } = render(AgentReplyRunBlockStoryHost, { state: "running", live: false });
    const runningCard = await runCard();

    await rerender({ state: "settled", live: false });

    const settledCard = screen.getByRole("link");

    expect(settledCard).toBe(runningCard);
    expect(settledCard.getAttribute("data-run-phase")).toBe("settled");
    expect(watch.calls).toBe(1);
  });
});
