// @vitest-environment jsdom

import { getPolls, type PollAttrs } from "@reintersect/tiptap/isomorphic";
import { Editor } from "@tiptap/core";
import { Fragment, Slice } from "@tiptap/pm/model";
import { StarterKit } from "@tiptap/starter-kit";
import { flushSync } from "svelte";
import { afterEach, describe, expect, it, vi } from "vitest";
import { canonicalizePolls } from "./clipboard";
import { Poll } from "./extension";

const uiStubs = vi.hoisted(() => {
  const create = async () => ({
    Button: (await import("#svelte/nodes/image/gallery/ButtonStub.test.svelte")).default,
    Checkbox: (await import("bits-ui")).Checkbox.Root,
    DateTimePicker: (await import("./DateTimePickerStub.test.svelte")).default,
    FacehashAvatar: (await import("#svelte/nodes/externalReference/Primitive.test.svelte")).default,
    cn: (...classes: ReadonlyArray<unknown>) => classes.filter(Boolean).join(" "),
    syncShimmerPhase: () => undefined,
  });
  const cache: { stubs?: Promise<Awaited<ReturnType<typeof create>>> } = {};

  return () => (cache.stubs ??= Promise.resolve(create()));
});

vi.mock("@reintersect/ui/utils", async (importOriginal) => {
  const { cn } = await uiStubs();

  return { ...(await importOriginal<Record<string, unknown>>()), cn };
});
vi.mock("@reintersect/ui/attachments", async (importOriginal) => {
  const { syncShimmerPhase } = await uiStubs();

  return { ...(await importOriginal<Record<string, unknown>>()), syncShimmerPhase };
});
vi.mock("@reintersect/ui/components/Button", async () => ({ default: (await uiStubs()).Button }));
vi.mock("@reintersect/ui/components/Checkbox", async () => ({
  default: (await uiStubs()).Checkbox,
}));
vi.mock("@reintersect/ui/components/DateTimePicker", async () => ({
  default: (await uiStubs()).DateTimePicker,
}));
vi.mock("@reintersect/ui/components/FacehashAvatar", async () => ({
  default: (await uiStubs()).FacehashAvatar,
}));

const attrs: PollAttrs = {
  id: "original",
  question: "Which day?",
  options: [
    { id: "monday", label: "Monday" },
    { id: "tuesday", label: "Tuesday" },
  ],
  allowMultiple: false,
  closesAt: null,
  published: false,
};
const editors: Editor[] = [];

afterEach(() => {
  editors.splice(0).forEach((editor) => {
    editor.destroy();
  });
  document.body.replaceChildren();
});

describe("poll node", () => {
  it("keeps field changes in undo history and clones pasted identities without deadlines", () => {
    const element = document.createElement("div");
    document.body.append(element);
    const editor = new Editor({
      element,
      extensions: [StarterKit, Poll.configure({ contexts: new Map() })],
      content: { type: "doc", content: [{ type: "poll", attrs }, { type: "paragraph" }] },
    });
    editors.push(editor);
    flushSync();
    editor.commands.setNodeSelection(0);
    editor.commands.updateAttributes("poll", { question: "What time?" });
    expect(getPolls(editor.getJSON())[0]?.question).toBe("What time?");
    editor.commands.undo();
    expect(getPolls(editor.getJSON())[0]?.question).toBe("Which day?");
    editor.commands.setTextSelection(editor.state.doc.content.size - 1);
    const source = editor.schema.nodes.poll?.create({ ...attrs, published: true, closesAt: 1234 });
    expect(source).toBeDefined();
    const slice = new Slice(Fragment.from(source), 0, 0);
    editor.view.someProp("handlePaste", (handlePaste) =>
      handlePaste(editor.view, new Event("paste") as ClipboardEvent, slice),
    );
    const polls = getPolls(editor.getJSON());
    expect(polls).toHaveLength(2);
    expect(polls[1]).toMatchObject({ question: attrs.question, published: false, closesAt: null });
    expect(polls[1]?.id).not.toBe(attrs.id);
    expect(polls[1]?.options[0]?.id).not.toBe(attrs.options[0]?.id);
  });

  it("copies only the authored question and choices from a live poll", () => {
    const root = document.createElement("div");
    const poll = document.createElement("section");
    poll.dataset.type = "poll";
    poll.dataset.poll = JSON.stringify(attrs);
    poll.innerHTML =
      "<h3>Which day?</h3><label>Monday</label><button>Remove my vote</button><p>4 responses</p><p>Ada</p>";
    root.append(poll);
    expect(canonicalizePolls(root)).toBe(true);
    expect(root.textContent).toBe("Which day?MondayTuesday");
    expect(root.querySelector("button")).toBeNull();
    expect(root.querySelector("[data-poll]")?.getAttribute("data-poll")).toBe(
      JSON.stringify(attrs),
    );
  });
});
