// @vitest-environment jsdom

import type { PollAttrs } from "@reintersect/tiptap/isomorphic";
import { flushSync, mount, tick, unmount } from "svelte";
import { afterEach, describe, expect, it, vi } from "vitest";
import PollCard from "./PollCard.svelte";
import PollEditor from "./PollEditor.svelte";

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
  id: "poll",
  question: "Which day?",
  options: [
    { id: "monday", label: "Monday" },
    { id: "tuesday", label: "Tuesday" },
  ],
  allowMultiple: false,
  closesAt: null,
  published: false,
};
const finishImmediately = () => {
  const animation = { onfinish: null as (() => void) | null, cancel: () => undefined };
  queueMicrotask(() => animation.onfinish?.());
  return animation as unknown as Animation;
};
Element.prototype.animate ??= finishImmediately;

const mounted: Array<ReturnType<typeof mount>> = [];

const element = <T extends HTMLElement>(root: ParentNode, selector: string) => {
  const match = root.querySelector<T>(selector);
  if (!match) throw new Error(`Expected element matching ${selector}`);
  return match;
};

const button = (name: string) => {
  const match = [...document.querySelectorAll("button")].find(
    (candidate) => candidate.textContent?.trim() === name,
  );
  if (!match) throw new Error(`Expected a ${name} button`);
  return match;
};

afterEach(async () => {
  await Promise.all(mounted.splice(0).map((component) => unmount(component)));
  document.body.replaceChildren();
});

describe("poll editing", () => {
  it("advances fields, appends an option, and stops Enter and Escape reaching the reply editor", async () => {
    const onChange = vi.fn();
    const onExit = vi.fn();
    const onUndo = vi.fn();
    const outerKeydown = vi.fn();
    const target = document.createElement("div");
    target.addEventListener("keydown", outerKeydown);
    document.body.append(target);
    mounted.push(mount(PollEditor, { target, props: { attrs, onChange, onExit, onUndo } }));
    flushSync();
    const question = element<HTMLInputElement>(target, '[data-poll-field="question"]');
    question.focus();
    question.dispatchEvent(
      new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true }),
    );
    await tick();
    await vi.waitFor(() => expect(document.activeElement?.id).toBe("monday"));
    element<HTMLInputElement>(target, "#tuesday").dispatchEvent(
      new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true }),
    );
    expect(onChange.mock.calls[0]?.[0].options).toHaveLength(3);
    question.dispatchEvent(
      new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }),
    );
    expect(onExit).toHaveBeenCalledOnce();
    question.dispatchEvent(
      new KeyboardEvent("keydown", { key: "z", ctrlKey: true, bubbles: true, cancelable: true }),
    );
    expect(onUndo).toHaveBeenCalledWith(false);
    expect(outerKeydown).not.toHaveBeenCalled();
  });

  it("does not interrupt IME composition", () => {
    const onChange = vi.fn();
    const outerKeydown = vi.fn();
    const target = document.createElement("div");
    target.addEventListener("keydown", outerKeydown);
    document.body.append(target);
    mounted.push(mount(PollEditor, { target, props: { attrs, onChange } }));
    flushSync();
    const event = new KeyboardEvent("keydown", {
      key: "Enter",
      isComposing: true,
      bubbles: true,
      cancelable: true,
    });
    element<HTMLInputElement>(document, "input").dispatchEvent(event);
    expect(event.defaultPrevented).toBe(false);
    expect(outerKeydown).not.toHaveBeenCalled();
    expect(onChange).not.toHaveBeenCalled();
  });

  it("keeps row controls out of the tab order so Tab moves between fields", () => {
    mounted.push(mount(PollEditor, { target: document.body, props: { attrs, onChange: vi.fn() } }));
    flushSync();
    const rowButtons = [...document.querySelectorAll<HTMLButtonElement>("[data-poll-row] button")];
    expect(rowButtons).toHaveLength(8);
    expect(rowButtons.every((control) => control.tabIndex === -1)).toBe(true);
    expect(
      [...document.querySelectorAll<HTMLInputElement>("[data-poll-field]")].map(
        (field) => field.tabIndex,
      ),
    ).toEqual([0, 0, 0]);
  });

  it("holds validation until focus leaves the poll", async () => {
    const blank = {
      ...attrs,
      question: "",
      options: attrs.options.map((option) => ({ ...option, label: "" })),
    };
    const outside = document.createElement("button");
    document.body.append(outside);
    mounted.push(
      mount(PollEditor, { target: document.body, props: { attrs: blank, onChange: vi.fn() } }),
    );
    flushSync();
    const question = element<HTMLInputElement>(document, '[data-poll-field="question"]');
    question.focus();
    question.dispatchEvent(
      new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true }),
    );
    await vi.waitFor(() => expect(document.activeElement?.id).toBe("monday"));
    flushSync();
    expect(document.body.textContent).not.toContain("before publishing");
    outside.focus();
    flushSync();
    expect(document.body.textContent).toContain("Add a question before publishing.");
    expect(document.body.textContent).toContain("Add 2–20 different answers before publishing.");
  });

  it("walks Enter from the question down through the options before appending one", async () => {
    const onChange = vi.fn();
    mounted.push(mount(PollEditor, { target: document.body, props: { attrs, onChange } }));
    flushSync();
    const press = (selector: string) =>
      element<HTMLInputElement>(document, selector).dispatchEvent(
        new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true }),
      );
    press('[data-poll-field="question"]');
    await vi.waitFor(() => expect(document.activeElement?.id).toBe("monday"));
    press("#monday");
    await vi.waitFor(() => expect(document.activeElement?.id).toBe("tuesday"));
    expect(onChange).not.toHaveBeenCalled();
    press("#tuesday");
    expect(
      onChange.mock.calls[0]?.[0].options.map(({ label }: { label: string }) => label),
    ).toEqual(["Monday", "Tuesday", ""]);
  });

  it("reorders an option with Alt+Arrow without the key reaching the reply editor", async () => {
    const onChange = vi.fn();
    const outerKeydown = vi.fn();
    const target = document.createElement("div");
    target.addEventListener("keydown", outerKeydown);
    document.body.append(target);
    mounted.push(mount(PollEditor, { target, props: { attrs, onChange } }));
    flushSync();
    const monday = element<HTMLInputElement>(target, "#monday");
    monday.focus();
    const down = new KeyboardEvent("keydown", {
      key: "ArrowDown",
      altKey: true,
      bubbles: true,
      cancelable: true,
    });
    monday.dispatchEvent(down);
    expect(down.defaultPrevented).toBe(true);
    expect(onChange).toHaveBeenCalledWith({ options: [attrs.options[1], attrs.options[0]] });
    await vi.waitFor(() => expect(document.activeElement?.id).toBe("monday"));
    monday.dispatchEvent(
      new KeyboardEvent("keydown", {
        key: "ArrowUp",
        altKey: true,
        bubbles: true,
        cancelable: true,
      }),
    );
    expect(onChange).toHaveBeenCalledOnce();
    expect(outerKeydown).not.toHaveBeenCalled();
  });

  it("removes an empty option with Backspace only while more than two remain", async () => {
    const onChange = vi.fn();
    const three = {
      ...attrs,
      options: [...attrs.options, { id: "wednesday", label: "" }],
    };
    mounted.push(mount(PollEditor, { target: document.body, props: { attrs: three, onChange } }));
    flushSync();
    const backspace = () =>
      new KeyboardEvent("keydown", { key: "Backspace", bubbles: true, cancelable: true });
    const monday = backspace();
    element<HTMLInputElement>(document, "#monday").dispatchEvent(monday);
    expect(monday.defaultPrevented).toBe(false);
    element<HTMLInputElement>(document, "#wednesday").dispatchEvent(backspace());
    expect(onChange).toHaveBeenCalledWith({ options: attrs.options });
    await vi.waitFor(() => expect(document.activeElement?.id).toBe("tuesday"));
    const tuesday = element<HTMLInputElement>(document, "#tuesday");
    expect(tuesday.selectionStart).toBe("Tuesday".length);
  });
});

describe("poll responses", () => {
  it("replaces a single vote and exposes named responses and respondent-based percentages", () => {
    const onSelect = vi.fn();
    mounted.push(
      mount(PollCard, {
        target: document.body,
        props: {
          snapshot: {
            attrs,
            votes: [
              { memberId: "viewer", optionId: "monday", name: "Ada" },
              { memberId: "other", optionId: "tuesday", name: "Grace" },
            ],
            closed: false,
          },
          interactive: true,
          memberId: "viewer",
          onSelect,
        },
      }),
    );
    flushSync();
    const option = element<HTMLInputElement>(document, '[value="tuesday"]');
    option.checked = true;
    option.dispatchEvent(new Event("change", { bubbles: true }));
    expect(onSelect).toHaveBeenCalledWith(["tuesday"]);
    expect(document.body.textContent).toContain("1 vote");
    expect(document.body.textContent).toContain("2 responses");
    expect(document.body.textContent).not.toContain("Ada");
    button("View responses").click();
    flushSync();
    expect(document.body.textContent).toContain("Ada");
    button("Remove my vote").click();
    expect(onSelect).toHaveBeenLastCalledWith([]);
  });

  it("toggles multiple answers", () => {
    const onSelect = vi.fn();
    mounted.push(
      mount(PollCard, {
        target: document.body,
        props: {
          snapshot: {
            attrs: { ...attrs, allowMultiple: true },
            votes: [{ memberId: "viewer", optionId: "monday", name: "Ada" }],
            closed: false,
          },
          interactive: true,
          memberId: "viewer",
          pending: true,
          onSelect,
        },
      }),
    );
    flushSync();
    const option = element<HTMLInputElement>(document, '[value="tuesday"]');
    option.checked = true;
    option.dispatchEvent(new Event("change", { bubbles: true }));
    expect(onSelect).toHaveBeenCalledWith(["monday", "tuesday"]);
  });
});
