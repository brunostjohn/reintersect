import type { JSONContent } from "@tiptap/core";
import {
  makeExternalReferenceNode,
  type ProvenanceResourceSource,
  projectAnchorText,
  provenanceMark,
} from "@reintersect/tiptap/isomorphic";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/svelte";
import { afterEach, assert, beforeEach, describe, expect, it, vi } from "vitest";
import DecisionResourcesPlayground from "./DecisionResourcesPlayground.svelte";
import {
  decisionResourceStatements,
  navigateToDecisionStatement,
} from "./decisionResourceStatements";

const capture = vi.hoisted(() => vi.fn());
vi.mock("$lib/analytics", () => ({ analytics: { capture } }));
class MockResizeObserver {
  observe() {}
  unobserve() {}
  disconnect() {}
}

beforeEach(() => vi.stubGlobal("ResizeObserver", MockResizeObserver));
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const ISSUE = {
  provider: "Linear" as const,
  externalRef: "linear:issue:PLT-418",
  url: "https://linear.app/reintersect/issue/PLT-418",
  title: "Write the replica reset runbook",
  statements: [
    {
      text: "Document the manual reset path.",
      quote: "Keep the reset instructions in the runbook.",
    },
    {
      text: "Link the runbook from the checklist.",
      quote: "Keep the reset instructions in the runbook.",
    },
  ],
};

const SOURCE: ProvenanceResourceSource = {
  kind: "resource",
  provider: "linear",
  ref: ISSUE.externalRef,
  label: ISSUE.title,
  url: ISSUE.url,
  part: { partId: "body", kind: "body", url: null, author: null, bot: false },
  quote: ISSUE.statements[0].quote,
  via: null,
};

const marked = (text: string, bold = false): JSONContent => ({
  type: "text",
  text,
  marks: [...provenanceMark([SOURCE]), ...(bold ? [{ type: "bold" }] : [])],
});

const DOCUMENT: JSONContent = {
  type: "doc",
  content: [
    { type: "paragraph", content: [marked("Repeated "), marked("statement.", true)] },
    { type: "paragraph", content: [marked("Repeated statement.")] },
  ],
};

describe("DecisionResources", () => {
  it.each([false, true])(
    "counts supported statements and navigates to the chosen one with interactive=%s",
    async (interactive) => {
      const { container } = render(DecisionResourcesPlayground, {
        resources: [ISSUE],
        interactive,
      });
      const citations = screen.getByRole("button", {
        name: "Show supported statements",
      });
      await fireEvent.click(citations);
      const dialog = await screen.findByRole("dialog", { name: "Supported statements" });

      expect(citations.getAttribute("aria-controls")).toBe(dialog.id);
      expect(within(dialog).getAllByRole("button")).toHaveLength(2);
      expect(within(dialog).getByText("2 statements")).not.toBeNull();
      expect(capture).toHaveBeenCalledWith("decision_resource_citations_viewed", {
        decision_id: "decision-resources-story",
        post_id: "post-resources-story",
        provider: "Linear",
        citation_count: 1,
        statement_count: 2,
      });
      await fireEvent.click(within(dialog).getByRole("button", { name: ISSUE.statements[1].text }));

      await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
      const targets = container.querySelectorAll("[data-provenance]");
      expect(document.activeElement).toBe(targets[1]);
      expect(targets[1]?.scrollIntoView).toHaveBeenCalled();
      expect(capture).toHaveBeenCalledWith("decision_resource_statement_viewed", {
        decision_id: "decision-resources-story",
        post_id: "post-resources-story",
        provider: "Linear",
      });
    },
  );

  it("shows passive Referenced pills for uncited resources regardless of read coverage", () => {
    render(DecisionResourcesPlayground, {
      resources: [
        { ...ISSUE, statements: [], coverage: "complete" },
        { ...ISSUE, externalRef: "linear:issue:PLT-419", coverage: "partial" },
        {
          ...ISSUE,
          externalRef: "linear:issue:PLT-420",
          statements: [],
          unavailableReason: "pending",
        },
      ],
    });

    expect(screen.getAllByText("Referenced")).toHaveLength(2);
    expect(screen.getByText("Cited")).not.toBeNull();
    expect(screen.queryByText(/^(Read|Partly read|Not read|No citations)$/)).toBeNull();
    expect(screen.queryByRole("button", { name: "Referenced" })).toBeNull();
  });

  it("keeps a cited resource labelled Cited when statement navigation is unavailable", async () => {
    render(DecisionResourcesPlayground, {
      resources: [{ ...ISSUE, citationCount: 1, statements: [] }],
    });
    await fireEvent.click(screen.getByRole("button", { name: "Show supported statements" }));

    expect(screen.getByText("Cited")).not.toBeNull();
    expect(await screen.findByText("Supporting statements aren’t available.")).not.toBeNull();
  });

  it("opens on hover and offers the same native button for keyboard and touch", async () => {
    render(DecisionResourcesPlayground, { resources: [ISSUE] });
    const trigger = screen.getByRole("button", { name: "Show supported statements" });
    expect(trigger.tagName).toBe("BUTTON");
    await fireEvent.pointerEnter(trigger, { pointerType: "mouse" });
    expect(await screen.findByRole("dialog", { name: "Supported statements" })).not.toBeNull();
    await fireEvent.click(trigger);
    const dialog = await screen.findByRole("dialog", { name: "Supported statements" });
    await fireEvent.keyDown(dialog, { key: "Escape" });
    await waitFor(() =>
      expect(
        screen.queryAllByRole("dialog").every((content) => content.dataset.state === "closed"),
      ).toBe(true),
    );
  });

  it("records citations as viewed once per decision resource across reopenings", async () => {
    render(DecisionResourcesPlayground, { resources: [ISSUE], interactive: true });
    const citations = screen.getByRole("button", { name: "Show supported statements" });

    await fireEvent.click(citations);
    await screen.findByRole("dialog", { name: "Supported statements" });
    await fireEvent.keyDown(document.activeElement ?? citations, { key: "Escape" });
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    await fireEvent.click(citations);
    await screen.findByRole("dialog", { name: "Supported statements" });

    expect(
      capture.mock.calls.filter(([event]) => event === "decision_resource_citations_viewed"),
    ).toHaveLength(1);
  });

  it("opens with Enter and returns focus to the Cited pill on Escape", async () => {
    render(DecisionResourcesPlayground, { resources: [ISSUE] });
    const trigger = screen.getByRole("button", { name: "Show supported statements" });
    trigger.focus();
    await fireEvent.keyDown(trigger, { key: "Enter" });
    const dialog = await screen.findByRole("dialog", { name: "Supported statements" });
    await fireEvent.keyDown(dialog, { key: "Escape" });
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(document.activeElement).toBe(trigger);
  });

  it("opens supported statements in a drawer on phones", async () => {
    vi.spyOn(window, "matchMedia").mockImplementation((query) => ({
      matches: query.includes("767"),
      media: query,
      onchange: null,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      addListener: vi.fn(),
      removeListener: vi.fn(),
      dispatchEvent: () => false,
    }));
    render(DecisionResourcesPlayground, { resources: [ISSUE] });
    await fireEvent.click(screen.getByRole("button", { name: "Show supported statements" }));
    const dialog = await screen.findByRole("dialog", { name: "Supported statements" });

    expect(dialog.hasAttribute("data-vaul-drawer")).toBe(true);
    expect(within(dialog).getAllByRole("button")).toHaveLength(2);
    await fireEvent.click(within(dialog).getByRole("button", { name: ISSUE.statements[0].text }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  });

  it("keeps captured identity and citations when live metadata is absent", async () => {
    render(DecisionResourcesPlayground, {
      resources: [{ ...ISSUE, coverage: null, synced: false }],
    });
    expect(screen.getByRole("link", { name: `PLT-418 ${ISSUE.title}` }).getAttribute("href")).toBe(
      ISSUE.url,
    );
    expect(screen.getByText("Cited")).not.toBeNull();
    await fireEvent.click(screen.getByRole("button", { name: "Show supported statements" }));
    expect(await screen.findByRole("dialog", { name: "Supported statements" })).not.toBeNull();
    expect(screen.getByText("2 statements")).not.toBeNull();
    expect(screen.queryByText("Read status unavailable")).toBeNull();
  });

  it("never renders a non-http snapshot url as a link", () => {
    render(DecisionResourcesPlayground, {
      resources: [{ ...ISSUE, url: "javascript:alert(1)", synced: false }],
    });

    expect(screen.queryByRole("link", { name: `PLT-418 ${ISSUE.title}` })).toBeNull();
    expect(document.querySelector('a[href^="javascript:"]')).toBeNull();
  });

  it("omits the ledger when the revision has no resources", () => {
    render(DecisionResourcesPlayground, { resources: [] });
    expect(screen.queryByTestId("decisionResourcesBlock")).toBeNull();
  });
});

describe("decision resource statement identity", () => {
  it("keeps a cited statement together across an inline resource without shifting later targets", () => {
    const reference = makeExternalReferenceNode({
      provider: "linear",
      identifier: "PLT-418",
      url: ISSUE.url,
      title: ISSUE.title,
    });
    const before = "Runtime is tracked in ";
    const after = ", which runs under ten minutes.";
    const statements = decisionResourceStatements({
      type: "doc",
      content: [
        { type: "paragraph", content: [marked(before), reference, marked(after)] },
        { type: "paragraph", content: [marked("Another supported statement.")] },
      ],
    });

    expect(statements.map(({ text, offset }) => ({ text, offset }))).toEqual([
      { text: `${before}${projectAnchorText(reference)}${after}`, offset: 0 },
      { text: "Another supported statement.", offset: before.length + after.length },
    ]);
  });

  it("keeps statements separate across uncited prose or different source quotes", () => {
    const reference = makeExternalReferenceNode({
      provider: "linear",
      identifier: "PLT-418",
      url: ISSUE.url,
      title: ISSUE.title,
    });
    const differentSource = {
      ...marked("Different evidence."),
      marks: provenanceMark([{ ...SOURCE, quote: "A separate source quote." }]),
    };

    for (const content of [
      [marked("First."), { type: "text", text: " Uncited. " }, marked("Second.")],
      [marked("First."), reference, differentSource],
    ]) {
      expect(
        decisionResourceStatements({ type: "doc", content: [{ type: "paragraph", content }] }),
      ).toHaveLength(2);
    }
  });

  it("retains rich paragraph context around the supported fragment", () => {
    const paragraph = {
      type: "paragraph",
      content: [
        { type: "text", text: "Before. " },
        marked("The "),
        { ...marked("@smoke"), marks: [...provenanceMark([SOURCE]), { type: "code" }] },
        marked(" project works."),
        { type: "text", text: " After." },
      ],
    };
    const [statement] = decisionResourceStatements({ type: "doc", content: [paragraph] });
    expect(statement?.content).toEqual(paragraph);
    expect(statement?.text).toBe("The @smoke project works.");
  });
  it("combines formatting fragments while retaining repeated statements as separate targets", () => {
    const statements = decisionResourceStatements(DOCUMENT);
    expect(statements.map(({ text, offset }) => ({ text, offset }))).toEqual([
      { text: "Repeated statement.", offset: 0 },
      { text: "Repeated statement.", offset: 19 },
    ]);
  });

  it("reveals only the Context ancestors before scrolling to its statement", () => {
    const [statement] = decisionResourceStatements(DOCUMENT);
    assert(statement);
    const revision = document.createElement("section");
    const context = document.createElement("details");
    const nested = document.createElement("details");
    const unrelated = document.createElement("details");
    const paragraph = document.createElement("p");
    const citation = document.createElement("span");
    citation.setAttribute("data-provenance-sources", statement.sourcesKey);
    citation.textContent = statement.text;
    paragraph.append(citation);
    nested.append(paragraph);
    context.append(nested);
    revision.append(context, unrelated);
    document.body.append(revision);
    const scroll = vi.fn(() => {
      expect(context.open).toBe(true);
      expect(nested.open).toBe(true);
    });
    citation.scrollIntoView = scroll;

    expect(navigateToDecisionStatement(revision, statement)).toBe(true);
    expect(scroll).toHaveBeenCalledOnce();
    expect(document.activeElement).toBe(citation);
    expect(unrelated.open).toBe(false);
    revision.remove();
  });

  it("targets the second occurrence only inside the selected revision", () => {
    const [first, second] = decisionResourceStatements(DOCUMENT);
    assert(first && second);
    const revision = document.createElement("section");
    const otherRevision = document.createElement("section");
    for (const container of [otherRevision, revision]) {
      for (const statement of [first, second]) {
        const paragraph = document.createElement("p");
        const citation = document.createElement("span");
        citation.setAttribute("data-provenance-sources", statement.sourcesKey);
        citation.textContent = statement.text;
        paragraph.append(citation);
        container.append(paragraph);
      }
      document.body.append(container);
    }

    expect(navigateToDecisionStatement(revision, second)).toBe(true);
    expect(document.activeElement).toBe(revision.querySelectorAll("span")[1]);
    expect(otherRevision.contains(document.activeElement)).toBe(false);
    otherRevision.remove();
    revision.remove();
  });
});
