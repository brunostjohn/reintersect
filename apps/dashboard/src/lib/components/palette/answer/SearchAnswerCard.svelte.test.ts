import type { SearchAnswer } from "@reintersect/backend/schema";
import { cleanup, fireEvent, render, screen } from "@testing-library/svelte";
import { afterEach, assert, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import SearchAnswerCard from "./SearchAnswerCardHarness.test.svelte";

const TRUNCATED_SNIPPET =
  "- **Ownership:** Fabia Becaus owns billing and invoicing, and the **dunning ema";

const QUERY = "who owns billing";

const capture = vi.hoisted(() => vi.fn());
const onOpen = vi.hoisted(() => vi.fn());
const retry = vi.hoisted(() => vi.fn());
const zero = vi.hoisted(() => ({ post: undefined as unknown }));

vi.mock("$lib/analytics", () => ({ analytics: { capture } }));
vi.mock("$lib/prefetches/usePostPrefetch.svelte", () => ({
  usePostPrefetchIntent: () => ({ intent: () => undefined }),
}));
vi.mock("$lib/components/zero", () => ({
  useZeroQuery: () => ({
    get current() {
      return (zero.post as typeof decisionPost | undefined)?.currentDecision;
    },
  }),
}));

const DECISION_TITLE = "Billing moves to the platform circle";

const decisionPost = {
  id: "post-9",
  currentDecision: {
    id: "decision-1",
    postId: "post-9",
    titleText: DECISION_TITLE,
    summaryText: "Platform owns billing from March.",
    document: {
      type: "doc",
      content: [
        {
          type: "paragraph",
          content: [{ type: "text", text: "Platform owns billing from March." }],
        },
      ],
    },
    resources: [],
    createdAt: Date.UTC(2026, 2, 14),
    updatedAt: Date.UTC(2026, 2, 14),
    resolvedById: "member-1",
    resolvedBy: { id: "member-1", user: { firstName: "Nadia", lastName: "Ali" } },
    sourceRunId: "run-1",
    sourceRun: { id: "run-1", commentCountAtResolve: 4, resolutionNote: null },
    participants: [],
  },
};

const decisionCitation = {
  kind: "decision",
  decisionId: "decision-1",
  postId: "post-9",
  teamSlug: "platform",
  title: DECISION_TITLE,
  permalink: "/circles/platform/conversation/post-9",
} as const;

const memoryCitation = {
  kind: "memory",
  memoryId: "memory-1",
  memoryKind: "knowledge",
  recordedOn: Date.UTC(2026, 2, 10),
  sourceLabel: "Conversation: Billing handover",
  text: "The platform circle owns billing and invoicing.",
  permalink: "/circles/platform/conversation/billing",
} as const;

const linkCitation = {
  kind: "link",
  connectorResourceId: "resource-1",
  webPageId: "page-1",
  url: "https://stripe.com/docs/billing/revenue-recovery",
  title: "Revenue recovery",
  siteName: "Stripe",
  snippet: "Smart retries recover failed payments before dunning emails go out.",
} as const;

const answer = (overrides: Partial<SearchAnswer> = {}): SearchAnswer => ({
  answer: "Billing sits with the platform circle.",
  citations: [
    memoryCitation,
    {
      kind: "conversation",
      conversationId: "post-1",
      title: "Billing handover",
      snippet: "We agreed the platform circle takes billing and invoicing from March.",
      permalink: "/circles/platform/conversation/post-1",
      date: Date.UTC(2026, 2, 14),
    },
  ],
  modelProvider: "AnthropicClaudeCode",
  promptVersion: "search-answer-1",
  latencyMs: 820,
  ...overrides,
});

class TestResizeObserver {
  observe() {}
  unobserve() {}
  disconnect() {}
}

vi.stubGlobal("ResizeObserver", TestResizeObserver);

beforeAll(async () => {
  await import("$lib/components/agents/mdx/AgentMarkdown.svelte");
}, 60_000);

beforeEach(() => {
  capture.mockClear();
  onOpen.mockClear();
  retry.mockClear();
  zero.post = undefined;
});

afterEach(cleanup);

describe("SearchAnswerCard", () => {
  it("renders nothing when there is no answer to show", () => {
    const { container } = render(SearchAnswerCard, {
      answer: null,
      query: QUERY,
      retry,
      state: "hidden",
    });

    expect(container.querySelector("section")).toBeNull();
    expect(capture).not.toHaveBeenCalled();
  });

  it("renders nothing while the answer is being written", () => {
    render(SearchAnswerCard, { answer: null, query: QUERY, retry, state: "loading" });

    expect(screen.queryByRole("region", { name: "Answer" })).toBeNull();
    expect(screen.queryByRole("status")).toBeNull();
  });

  it("says the answer is on the way without drawing it yet", () => {
    render(SearchAnswerCard, { answer: null, query: QUERY, retry, state: "answering" });

    expect(screen.getByRole("region", { name: "Answer" })).toBeTruthy();
    expect(screen.getByRole("status").textContent?.trim()).toBe("Finding the answer…");
    expect(screen.queryByRole("option")).toBeNull();
    expect(document.querySelectorAll(".shimmer-block")).toHaveLength(2);
    expect(capture).not.toHaveBeenCalled();
  });

  it("offers a retry when the answer failed", async () => {
    render(SearchAnswerCard, { answer: null, query: QUERY, retry, state: "error" });

    expect(screen.getByText("Couldn't answer that. Try again.")).toBeTruthy();
    await fireEvent.click(screen.getByRole("option", { name: "Try again" }));

    expect(retry).toHaveBeenCalledOnce();
  });

  it("retries from the keyboard", async () => {
    render(SearchAnswerCard, { answer: null, query: QUERY, retry, state: "error" });

    const root = document.querySelector("[data-command-root]");

    assert(root);
    await fireEvent.keyDown(root, { key: "ArrowDown" });

    expect(screen.getByRole("option", { name: "Try again" }).getAttribute("aria-selected")).toBe(
      "true",
    );

    await fireEvent.keyDown(root, { key: "Enter" });

    expect(retry).toHaveBeenCalledOnce();
  });

  it("walks the answer and its citations with the arrow keys, scrolls each into view and opens it on Enter", async () => {
    render(SearchAnswerCard, { answer: answer(), onOpen, query: QUERY, retry, state: "populated" });

    const root = document.querySelector("[data-command-root]");
    const options = screen.getAllByRole("option");

    assert(root);
    await fireEvent.keyDown(root, { key: "ArrowDown" });
    await fireEvent.keyDown(root, { key: "ArrowDown" });
    await fireEvent.keyDown(root, { key: "ArrowDown" });

    expect(options.map((option) => option.getAttribute("aria-selected"))).toEqual([
      "false",
      "false",
      "true",
    ]);
    await vi.waitFor(() => {
      expect(vi.mocked(Element.prototype.scrollIntoView).mock.contexts).toContain(options[2]);
    });

    capture.mockClear();
    await fireEvent.keyDown(root, { key: "Enter" });

    expect(capture).toHaveBeenCalledExactlyOnceWith("search_answer_clicked", {
      citation_kind: "conversation",
      position: 1,
      query_length: QUERY.length,
      search_surface: "palette",
    });
    expect(onOpen).toHaveBeenCalledOnce();
  });

  it("scrolls a long answer with the arrows, then moves on at its edge", async () => {
    render(SearchAnswerCard, { answer: answer(), onOpen, query: QUERY, retry, state: "populated" });

    const [prose, firstSource] = screen.getAllByRole("option");
    const viewport = prose?.closest("[data-scroll-area-viewport]");
    const scrollBy = vi.fn();
    const box = (top: number, bottom: number) =>
      ({ top, bottom, left: 0, right: 0, x: 0, y: top, width: 0, height: bottom - top }) as DOMRect;

    assert(prose && firstSource && viewport instanceof HTMLElement);
    viewport.scrollBy = scrollBy;
    vi.spyOn(viewport, "getBoundingClientRect").mockReturnValue(box(0, 200));
    const proseBox = vi.spyOn(prose, "getBoundingClientRect").mockReturnValue(box(0, 300));

    await fireEvent.keyDown(prose, { key: "ArrowDown" });

    expect(prose.getAttribute("aria-selected")).toBe("true");

    await fireEvent.keyDown(prose, { key: "ArrowDown" });

    expect(scrollBy).toHaveBeenCalledExactlyOnceWith({ top: 48, behavior: "smooth" });
    expect(prose.getAttribute("aria-selected")).toBe("true");

    proseBox.mockReturnValue(box(-100, 200));
    await fireEvent.keyDown(prose, { key: "ArrowDown" });

    expect(scrollBy).toHaveBeenCalledOnce();
    expect(firstSource.getAttribute("aria-selected")).toBe("true");

    await fireEvent.keyDown(prose, { key: "ArrowUp" });
    await fireEvent.keyDown(prose, { key: "ArrowUp" });

    expect(prose.getAttribute("aria-selected")).toBe("true");
    expect(scrollBy).toHaveBeenLastCalledWith({ top: -48, behavior: "smooth" });

    capture.mockClear();
    await fireEvent.keyDown(prose, { key: "Enter" });

    expect(capture).not.toHaveBeenCalled();
    expect(onOpen).not.toHaveBeenCalled();
  });

  it("shows the answer with a chip per citation", () => {
    render(SearchAnswerCard, { answer: answer(), onOpen, query: QUERY, retry, state: "populated" });

    expect(screen.getByText("Billing sits with the platform circle.")).toBeTruthy();
    expect(screen.getByText("The platform circle owns billing and invoicing.")).toBeTruthy();
    expect(screen.getByText("Billing handover")).toBeTruthy();
    expect(screen.getAllByRole("option").map((option) => option.getAttribute("href"))).toEqual([
      null,
      "/circles/platform/conversation/billing",
      "/circles/platform/conversation/post-1",
    ]);
  });

  it("leaves a memory without a permalink unlinked", () => {
    const withoutPermalink = answer({
      citations: [{ ...memoryCitation, text: "No source to open.", permalink: null }],
    });

    render(SearchAnswerCard, { answer: withoutPermalink, query: QUERY, retry, state: "populated" });

    expect(screen.getAllByRole("option").map((option) => option.getAttribute("href"))).toEqual([
      null,
    ]);
    expect(screen.getByText("No source to open.")).toBeTruthy();
  });

  it("captures one shown event per query", async () => {
    const { rerender } = render(SearchAnswerCard, {
      answer: answer(),
      query: QUERY,
      retry,
      state: "populated",
    });

    expect(capture).toHaveBeenCalledExactlyOnceWith("search_answer_shown", {
      query_length: QUERY.length,
      search_surface: "palette",
      citation_count: 2,
      memory_citation_count: 1,
      conversation_citation_count: 1,
      call_citation_count: 0,
      link_citation_count: 0,
      latency_ms: 820,
      model_provider: "AnthropicClaudeCode",
      prompt_version: "search-answer-1",
    });

    await rerender({ answer: null, query: QUERY, retry, state: "loading" });
    await rerender({ answer: answer(), query: QUERY, retry, state: "populated" });

    expect(capture).toHaveBeenCalledOnce();

    await rerender({
      answer: answer(),
      query: "who owns invoicing too",
      retry,
      state: "populated",
    });

    expect(capture).toHaveBeenCalledTimes(2);
  });

  it("shows the decision card instead of a chip when a citation is a decision", async () => {
    zero.post = decisionPost;
    const decided = answer({ citations: [decisionCitation] });

    render(SearchAnswerCard, { answer: decided, onOpen, query: QUERY, retry, state: "populated" });
    capture.mockClear();

    expect(screen.getByRole("heading", { name: DECISION_TITLE })).toBeTruthy();
    expect(screen.queryByRole("list")).toBeNull();

    await fireEvent.click(screen.getByRole("option", { name: /Open the conversation/ }));

    expect(capture).toHaveBeenCalledExactlyOnceWith("search_answer_clicked", {
      citation_kind: "decision",
      position: 0,
      query_length: QUERY.length,
      search_surface: "palette",
    });
    expect(onOpen).toHaveBeenCalledOnce();
  });

  it("renders nothing for a decision the member cannot read", () => {
    const decided = answer({ citations: [decisionCitation] });

    render(SearchAnswerCard, { answer: decided, onOpen, query: QUERY, retry, state: "populated" });

    expect(screen.queryByText(DECISION_TITLE)).toBeNull();
    expect(screen.queryByRole("list")).toBeNull();
  });

  it("renders the answer and every excerpt as markdown", async () => {
    const formatted = answer({
      answer: "**Fabia Becaus** owns billing.\n\n- Invoicing moved in March",
      citations: [
        { ...memoryCitation, text: "Billing sits with **the platform circle**." },
        {
          kind: "conversation",
          conversationId: "post-1",
          title: "Billing handover",
          snippet: "We agreed the *platform* circle takes billing.",
          permalink: "/circles/platform/conversation/post-1",
          date: Date.UTC(2026, 2, 14),
        },
      ],
    });

    render(SearchAnswerCard, {
      answer: formatted,
      onOpen,
      query: QUERY,
      retry,
      state: "populated",
    });

    const bold = await vi.waitFor(() => {
      const found = [...document.querySelectorAll("strong")].map((node) => node.textContent);

      expect(found).toEqual(["Fabia Becaus", "the platform circle"]);

      return found;
    });

    expect(bold).toHaveLength(2);
    expect(document.querySelectorAll(".answerProse li")).not.toHaveLength(0);
    expect(document.querySelector("em")?.textContent).toBe("platform");
    expect(document.body.textContent).not.toContain("**");
  });

  it("leaks no markup from an excerpt cropped mid markdown", async () => {
    const cropped = answer({
      citations: [
        {
          kind: "conversation",
          conversationId: "post-1",
          title: "Billing handover",
          snippet: `${TRUNCATED_SNIPPET}\n<Mention type="conversation" id="post-1`,
          permalink: "/circles/platform/conversation/post-1",
          date: Date.UTC(2026, 2, 14),
        },
      ],
    });

    render(SearchAnswerCard, { answer: cropped, onOpen, query: QUERY, retry, state: "populated" });

    await vi.waitFor(() => {
      expect(document.querySelector("strong")?.textContent).toBe("Ownership:");
    });

    expect(document.body.textContent).toContain("Fabia Becaus owns billing and invoicing");
    expect(document.body.textContent).not.toContain("**");
    expect(document.body.textContent).not.toContain("<Mention");
    expect(document.body.textContent).not.toContain("Mention type");
  });

  it("closes the palette when a link inside the answer is followed", async () => {
    const linked = answer({
      answer: "Billing sits with [the platform circle](/circles/platform).",
      citations: [],
    });

    render(SearchAnswerCard, { answer: linked, onOpen, query: QUERY, retry, state: "populated" });

    const link = await screen.findByRole("link", { name: "the platform circle" });

    capture.mockClear();
    await fireEvent.click(link);

    expect(onOpen).toHaveBeenCalledOnce();
    expect(capture).not.toHaveBeenCalled();
  });

  it("renders a link citation as a row that opens the page in a new tab", () => {
    render(SearchAnswerCard, {
      answer: answer({ citations: [linkCitation] }),
      onOpen,
      query: QUERY,
      retry,
      state: "populated",
    });

    const link = screen.getByRole("option", { name: /Revenue recovery/ });

    expect(link.getAttribute("href")).toBe(linkCitation.url);
    expect(link.getAttribute("target")).toBe("_blank");
    expect(link.dataset.provider).toBeUndefined();
    expect(screen.getByText("Link · Stripe")).toBeTruthy();
    expect(screen.getByText(linkCitation.snippet)).toBeTruthy();
  });

  it("counts link citations and captures the one a member opens", async () => {
    render(SearchAnswerCard, {
      answer: answer({ citations: [memoryCitation, linkCitation] }),
      onOpen,
      query: QUERY,
      retry,
      state: "populated",
    });

    expect(capture).toHaveBeenCalledWith(
      "search_answer_shown",
      expect.objectContaining({ citation_count: 2, link_citation_count: 1 }),
    );
    capture.mockClear();

    await fireEvent.click(screen.getByRole("option", { name: /Revenue recovery/ }));

    expect(capture).toHaveBeenCalledExactlyOnceWith("search_answer_clicked", {
      citation_kind: "link",
      position: 1,
      query_length: QUERY.length,
      search_surface: "palette",
    });
    expect(onOpen).toHaveBeenCalledOnce();
  });

  it("captures the citation a member opens", async () => {
    render(SearchAnswerCard, { answer: answer(), onOpen, query: QUERY, retry, state: "populated" });
    capture.mockClear();

    await fireEvent.click(screen.getAllByRole("option")[2]);

    expect(capture).toHaveBeenCalledExactlyOnceWith("search_answer_clicked", {
      citation_kind: "conversation",
      position: 1,
      query_length: QUERY.length,
      search_surface: "palette",
    });
    expect(onOpen).toHaveBeenCalledOnce();
  });

  it("marks what came from a call and reports it as a call", async () => {
    const fromCall = answer({
      citations: [
        {
          ...memoryCitation,
          memoryId: "memory-call",
          text: "Bruno sends the partner brief by tomorrow.",
          sourceLabel: "Call · Partner sync · 12:34",
          sourceKind: "call",
          permalink: "/circles/platform/conversation/post-7/call/call-1/summary?segment=12",
        },
        {
          kind: "conversation",
          conversationId: "call-1",
          conversationKind: "call",
          title: "Partner sync",
          snippet: "I'll send the partner brief by tomorrow.",
          permalink: "/circles/platform/conversation/post-7/call/call-1/summary?segment=12",
          date: Date.UTC(2026, 2, 14),
        },
        memoryCitation,
      ],
    });

    render(SearchAnswerCard, { answer: fromCall, onOpen, query: QUERY, retry, state: "populated" });

    expect(screen.getByText("Call")).toBeTruthy();
    expect(screen.queryByText(/^Conversation ·/)).toBeNull();
    expect(capture).toHaveBeenCalledExactlyOnceWith(
      "search_answer_shown",
      expect.objectContaining({
        citation_count: 3,
        memory_citation_count: 2,
        conversation_citation_count: 1,
        call_citation_count: 2,
      }),
    );

    capture.mockClear();
    const links = screen.getAllByRole("option");

    await fireEvent.click(links[1]);
    await fireEvent.click(links[3]);

    expect(capture.mock.calls.map(([, properties]) => properties.citation_kind)).toEqual([
      "call",
      "memory",
    ]);
  });
});
