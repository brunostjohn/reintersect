import { m } from "@reintersect/copy/messages";
import { cleanup, fireEvent, render, screen } from "@testing-library/svelte";
import { tick } from "svelte";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import AgentReplyDecisionBlockStoryHost from "./AgentReplyDecisionBlockStoryHost.svelte";
import {
  DECISION_BLOCK_STORY_FAILURE_REASON,
  DECISION_BLOCK_STORY_REQUESTER_FIRST_NAME,
  DECISION_BLOCK_STORY_TITLE,
} from "./decisionStoryFixtures";

const motion = vi.hoisted(() => ({ reduced: { current: false } }));

vi.mock("svelte/motion", () => ({ prefersReducedMotion: motion.reduced }));
vi.mock("$app/paths", () => ({ resolve: (path: string) => path }));
vi.mock("$lib/analytics", () => ({ analytics: { capture: vi.fn() } }));

const groupName = m.common_labels_decision();
const drafting = m.circles_agent_decision_block_drafting();
const requesterName = `${DECISION_BLOCK_STORY_REQUESTER_FIRST_NAME} Okafor`;
const askedByRequester = m.circles_agent_decision_block_asked_by({ name: requesterName });
const openCard = m.mentions_decision_card_open_label({ title: DECISION_BLOCK_STORY_TITLE });

beforeAll(() => {
  vi.stubGlobal(
    "ResizeObserver",
    class ResizeObserverMock {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  );
});

afterAll(() => vi.unstubAllGlobals());

afterEach(() => {
  cleanup();
  motion.reduced.current = false;
});

describe("AgentReplyDecisionBlock states", () => {
  it("shows a labelled skeleton while the run loads", async () => {
    render(AgentReplyDecisionBlockStoryHost, { state: "loading" });

    expect(
      await screen.findByRole("status", { name: m.circles_agent_decision_block_loading() }),
    ).toBeTruthy();
    expect(screen.queryByRole("group")).toBeNull();
  });

  it("shows one muted line when the run cannot be loaded", async () => {
    render(AgentReplyDecisionBlockStoryHost, { state: "error" });

    expect(await screen.findByText(m.circles_agent_decision_block_error())).toBeTruthy();
    expect(screen.queryByRole("group")).toBeNull();
  });

  it("shows one muted line when the run is unavailable", async () => {
    render(AgentReplyDecisionBlockStoryHost, { state: "unavailable" });

    expect(await screen.findByText(m.circles_agent_decision_block_unavailable())).toBeTruthy();
    expect(screen.queryByRole("group")).toBeNull();
  });

  it.each([
    ["queued", m.circles_decision_stage_gathering()],
    ["gathering", m.circles_decision_stage_gathering()],
    ["extracting", m.circles_decision_stage_extracting()],
    ["composing", m.circles_decision_stage_composing()],
    ["publishing", m.circles_agent_decision_block_stage_publishing()],
  ] as const)("shows the drafting line for %s", async (state, stage) => {
    render(AgentReplyDecisionBlockStoryHost, { state });

    await screen.findByRole("group", { name: groupName });

    const status = screen.getByRole("status");

    expect(status.textContent).toContain(drafting);
    expect(status.textContent).toContain(stage);
    expect(screen.getByText(askedByRequester)).toBeTruthy();
    expect(screen.queryByRole("button", { name: openCard })).toBeNull();
  });

  it("shows loading instead of drafting for a published revision still synchronizing", async () => {
    render(AgentReplyDecisionBlockStoryHost, { state: "publishedLoading" });

    expect(
      await screen.findByRole("status", { name: m.circles_agent_decision_block_loading() }),
    ).toBeTruthy();
    expect(screen.queryByText(drafting)).toBeNull();
    expect(screen.queryByRole("button", { name: openCard })).toBeNull();
  });

  it("names the viewer as the requester when they asked", async () => {
    render(AgentReplyDecisionBlockStoryHost, { state: "extracting", askedByViewer: true });

    await screen.findByRole("group", { name: groupName });

    expect(
      screen.getByText(
        m.circles_agent_decision_block_asked_by({
          name: m.common_labels_you().toLocaleLowerCase(),
        }),
      ),
    ).toBeTruthy();
    expect(screen.queryByText(askedByRequester)).toBeNull();
  });

  it("shows the published decision as the inline card", async () => {
    render(AgentReplyDecisionBlockStoryHost, { state: "published" });

    expect(await screen.findByRole("button", { name: openCard })).toBeTruthy();
    expect(screen.getByRole("group", { name: groupName })).toBeTruthy();
    expect(screen.queryByText(drafting)).toBeNull();
    expect(screen.queryByText(m.common_labels_superseded())).toBeNull();
  });

  it("marks a published decision that was superseded", async () => {
    render(AgentReplyDecisionBlockStoryHost, { state: "publishedSuperseded" });

    await screen.findByRole("button", { name: openCard });

    expect(screen.getByText(m.common_labels_superseded(), { exact: false })).toBeTruthy();
  });

  it("marks a published decision that was removed", async () => {
    render(AgentReplyDecisionBlockStoryHost, { state: "publishedRemoved" });

    await screen.findByRole("button", { name: openCard });

    expect(screen.getByText(m.circles_decision_viewer_removed(), { exact: false })).toBeTruthy();
  });

  it("explains why there is no decision with the run's reason", async () => {
    render(AgentReplyDecisionBlockStoryHost, { state: "insufficient" });

    await screen.findByRole("group", { name: groupName });

    const status = screen.getByRole("status");

    expect(status.textContent).toContain(m.circles_decision_insufficient());
    expect(status.textContent).toContain(DECISION_BLOCK_STORY_FAILURE_REASON);
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("falls back to the generic reason when the run has none", async () => {
    render(AgentReplyDecisionBlockStoryHost, { state: "insufficientGeneric" });

    await screen.findByRole("group", { name: groupName });

    const status = screen.getByRole("status");

    expect(status.textContent).toContain(m.circles_decision_insufficient());
    expect(status.textContent).toContain(m.circles_decision_insufficient_reason());
  });

  it("announces a failed run as a status, not an alert", async () => {
    render(AgentReplyDecisionBlockStoryHost, { state: "failed" });

    await screen.findByRole("group", { name: groupName });

    const status = screen.getByRole("status");

    expect(status.textContent).toContain(m.circles_decision_failed());
    expect(status.textContent).toContain(m.circles_agent_decision_block_failed_reason());
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("says a newer request replaced the draft when another run is the latest", async () => {
    render(AgentReplyDecisionBlockStoryHost, { state: "superseded" });

    await screen.findByRole("group", { name: groupName });

    const status = screen.getByRole("status");

    expect(status.textContent).toContain(m.circles_agent_decision_block_replaced());
    expect(status.textContent).not.toContain(m.circles_agent_decision_block_cancelled());
  });

  it.each(["cancelled", "cancelledStillLatest"] as const)(
    "says the request was cancelled for %s",
    async (state) => {
      render(AgentReplyDecisionBlockStoryHost, { state });

      await screen.findByRole("group", { name: groupName });

      const status = screen.getByRole("status");

      expect(status.textContent).toContain(m.circles_agent_decision_block_cancelled());
      expect(status.textContent).not.toContain(m.circles_agent_decision_block_replaced());
    },
  );
});

describe("AgentReplyDecisionBlock liveness", () => {
  it("keeps the drafting line still while the block is not live", async () => {
    const { container } = render(AgentReplyDecisionBlockStoryHost, {
      state: "composing",
      live: false,
    });

    await screen.findByRole("group", { name: groupName });

    expect(screen.getByRole("status").textContent).toContain(drafting);
    expect(container.querySelector(".shimmer")).toBeNull();
  });

  it("shimmers the drafting line while the block is live", async () => {
    render(AgentReplyDecisionBlockStoryHost, { state: "composing", live: true });

    await screen.findByRole("group", { name: groupName });

    expect(screen.getByRole("status").querySelector(".shimmer")).not.toBeNull();
  });
});

describe("AgentReplyDecisionBlock structure", () => {
  it("keeps the outer root when the row arrives after loading", async () => {
    const { rerender } = render(AgentReplyDecisionBlockStoryHost, { state: "loading" });
    const loading = await screen.findByRole("status", {
      name: m.circles_agent_decision_block_loading(),
    });
    const outerRoot = loading.parentElement;

    await rerender({ state: "extracting" });

    const group = await screen.findByRole("group", { name: groupName });

    expect(outerRoot).not.toBeNull();
    expect(group.parentElement).toBe(outerRoot);
    expect(outerRoot?.isConnected).toBe(true);
  });

  it("keeps the drafting content until its fade ends, then shows only the card", async () => {
    const { container, rerender } = render(AgentReplyDecisionBlockStoryHost, {
      state: "extracting",
    });
    const group = await screen.findByRole("group", { name: groupName });

    await rerender({ state: "published" });

    await screen.findByRole("button", { name: openCard });

    const leaving = container.querySelector<HTMLElement>("[data-decision-draft='leaving']");

    expect(screen.getByRole("group", { name: groupName })).toBe(group);
    expect(leaving).not.toBeNull();
    expect(leaving?.getAttribute("aria-hidden")).toBe("true");
    expect(leaving?.textContent).toContain(drafting);
    expect(leaving?.textContent).toContain(requesterName);
    expect(screen.queryByRole("status")).toBeNull();

    if (leaving) await fireEvent.animationEnd(leaving);

    expect(container.querySelector("[data-decision-draft]")).toBeNull();
    expect(screen.queryByText(drafting)).toBeNull();
    expect(screen.getByRole("button", { name: openCard })).toBeTruthy();
  });

  it("ignores animation ends that bubble from inside the fading content", async () => {
    const { container, rerender } = render(AgentReplyDecisionBlockStoryHost, {
      state: "composing",
    });

    await screen.findByRole("group", { name: groupName });
    await rerender({ state: "published" });
    await screen.findByRole("button", { name: openCard });

    const leaving = container.querySelector<HTMLElement>("[data-decision-draft='leaving']");
    const inner = leaving?.querySelector("p");

    if (inner) await fireEvent.animationEnd(inner);

    expect(container.querySelector("[data-decision-draft='leaving']")).not.toBeNull();
  });

  it("drops the drafting content when its fade is cancelled", async () => {
    const { container, rerender } = render(AgentReplyDecisionBlockStoryHost, {
      state: "extracting",
    });

    await screen.findByRole("group", { name: groupName });
    await rerender({ state: "published" });
    await screen.findByRole("button", { name: openCard });

    const leaving = container.querySelector<HTMLElement>("[data-decision-draft='leaving']");

    expect(leaving).not.toBeNull();

    leaving?.dispatchEvent(new Event("animationcancel"));
    await tick();

    expect(container.querySelector("[data-decision-draft]")).toBeNull();
  });

  it("swaps straight to the card under reduced motion", async () => {
    motion.reduced.current = true;

    const { container, rerender } = render(AgentReplyDecisionBlockStoryHost, {
      state: "extracting",
    });

    await screen.findByRole("group", { name: groupName });
    await rerender({ state: "published" });
    await screen.findByRole("button", { name: openCard });

    expect(container.querySelector("[data-decision-draft]")).toBeNull();
    expect(screen.queryByText(drafting)).toBeNull();
  });

  it("does not replay the reveal for a block that mounts already published", async () => {
    render(AgentReplyDecisionBlockStoryHost, { state: "published" });

    const card = await screen.findByRole("button", { name: openCard });

    expect(card.closest(".animate-message-reveal")).toBeNull();
  });
});
