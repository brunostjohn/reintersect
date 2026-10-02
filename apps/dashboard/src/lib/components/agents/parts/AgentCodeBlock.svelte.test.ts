import { cleanup, fireEvent, render, screen } from "@testing-library/svelte";
import { Array } from "effect";
import { afterEach, describe, expect, it } from "vitest";
import Harness from "./AgentCodeBlockHarness.test.svelte";

const SOURCE = "const first = 1;\nconst second = 2;";
const LONG_SOURCE = Array.makeBy(21, (index) => `const line${index} = ${index};`).join("\n");

const codeToken = (text: string) =>
  ({ type: "code", raw: `\`\`\`\n${text}\n\`\`\``, lang: "", text }) as const;

const code = () => document.querySelector("pre code");
const collapsedBody = () => document.querySelector(".code-block-collapsed");
const collapsedCount = () => document.querySelectorAll(".code-block-collapsed").length;
const expandButton = () => screen.getByRole("button", { name: "Expand code block (21 lines)" });
const expandButtons = () => screen.getAllByRole("button", { name: "Expand code block (21 lines)" });

afterEach(() => cleanup());

describe("AgentCodeBlock streaming", () => {
  it("renders a streaming fence without a language as plain text until it completes", async () => {
    const view = render(Harness, { token: codeToken(SOURCE), id: "stream", streaming: true });

    expect(code()?.textContent).toBe(SOURCE);
    expect(code()?.querySelector("span")).toBeNull();

    await view.rerender({ token: codeToken(SOURCE), id: "stream", streaming: false });

    expect(code()?.textContent).toBe(SOURCE);
    expect(code()?.querySelector('[class^="hljs-"]')).not.toBeNull();
  });
});

describe("AgentCodeBlock disclosure", () => {
  it("expands with local state when no conversation is in scope", async () => {
    render(Harness, { token: codeToken(LONG_SOURCE), id: "local" });

    expect(collapsedBody()).not.toBeNull();

    await fireEvent.click(expandButton());

    expect(collapsedBody()).toBeNull();
  });

  it("keeps an expanded block open across a remount in the same conversation", async () => {
    const props = {
      token: codeToken(LONG_SOURCE),
      id: "remount",
      conversationId: "agent-code-block-remount",
    };
    const view = render(Harness, props);

    await fireEvent.click(expandButton());
    await view.rerender({ ...props, visible: false });
    await view.rerender({ ...props, visible: true });

    expect(collapsedBody()).toBeNull();
  });

  it("keeps its key when streamdown hands the block a new mount id", async () => {
    const props = {
      token: codeToken(LONG_SOURCE),
      id: "first-mount",
      conversationId: "agent-code-block-new-id",
    };
    const view = render(Harness, props);

    await fireEvent.click(expandButton());
    await view.rerender({ ...props, visible: false });
    await view.rerender({ ...props, id: "second-mount", visible: true });

    expect(collapsedBody()).toBeNull();
  });

  it("gives identical blocks in one text their own state across a remount", async () => {
    const props = {
      token: codeToken(LONG_SOURCE),
      id: "copy",
      copies: 2,
      conversationId: "agent-code-block-copies",
    };
    const view = render(Harness, props);

    await fireEvent.click(expandButtons()[1] as HTMLElement);
    await view.rerender({ ...props, visible: false });
    await view.rerender({ ...props, visible: true });

    expect(collapsedCount()).toBe(1);
    expect(expandButtons()).toHaveLength(1);
  });

  it("forgets the choice on remount when the text provides no block keys", async () => {
    const props = {
      token: codeToken(LONG_SOURCE),
      id: "unkeyed",
      keyed: false,
      conversationId: "agent-code-block-unkeyed",
    };
    const view = render(Harness, props);

    await fireEvent.click(expandButton());
    await view.rerender({ ...props, visible: false });
    await view.rerender({ ...props, visible: true });

    expect(collapsedBody()).not.toBeNull();
  });

  it("starts collapsed in a conversation where the block was never expanded", async () => {
    const first = render(Harness, {
      token: codeToken(LONG_SOURCE),
      id: "fresh",
      conversationId: "agent-code-block-origin",
    });

    await fireEvent.click(expandButton());
    first.unmount();
    render(Harness, {
      token: codeToken(LONG_SOURCE),
      id: "fresh",
      conversationId: "agent-code-block-elsewhere",
    });

    expect(collapsedBody()).not.toBeNull();
  });
});
