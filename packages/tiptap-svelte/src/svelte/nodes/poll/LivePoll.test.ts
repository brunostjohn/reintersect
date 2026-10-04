// @vitest-environment jsdom

import type { PollAttrs } from "@reintersect/tiptap/isomorphic";
import type { PollData } from "./types";
import { flushSync, mount, unmount } from "svelte";
import { afterEach, describe, expect, it, vi } from "vitest";
import LivePoll from "./LivePollHarness.test.svelte";
import PollNode from "./PollNodeHarness.test.svelte";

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
  question: "When?",
  options: [
    { id: "a", label: "Monday" },
    { id: "b", label: "Tuesday" },
  ],
  allowMultiple: false,
  published: true,
  closesAt: null,
};
const finishImmediately = () => {
  const animation = { onfinish: null as (() => void) | null, cancel: () => undefined };
  queueMicrotask(() => animation.onfinish?.());
  return animation as unknown as Animation;
};
Element.prototype.animate ??= finishImmediately;

const mounted: Array<ReturnType<typeof mount>> = [];
const poll = (closesAt: number | null): PollData => ({
  question: attrs.question,
  options: attrs.options,
  allowMultiple: attrs.allowMultiple,
  closesAt,
  firstVotedAt: 1,
  closedAt: null,
  createdByMemberId: "author",
  votes: [],
});

const settingsButton = () =>
  document.querySelector<HTMLButtonElement>('button[aria-label="Poll settings"]');

const closeButton = () => {
  if (!document.querySelector("[data-date-time-picker-stub]")) {
    settingsButton()?.click();
    flushSync();
  }
  const match = [...document.querySelectorAll("button")].find(
    (candidate) => candidate.textContent?.trim() === "Close poll",
  );
  if (!match) throw new Error("Expected a Close poll button");
  return match;
};

afterEach(async () => {
  await Promise.all(mounted.splice(0).map((component) => unmount(component)));
  document.body.replaceChildren();
  vi.useRealTimers();
});

describe("live polls", () => {
  it("reschedules a deadline beyond the browser timer limit", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(1000);
    const duration = 31 * 86_400_000;
    mounted.push(
      mount(LivePoll, {
        target: document.body,
        props: { attrs, poll: poll(Date.now() + duration) },
      }),
    );
    flushSync();
    await vi.advanceTimersByTimeAsync(2_147_483_647);
    flushSync();
    expect(document.querySelector("fieldset")?.disabled).toBe(false);
    await vi.advanceTimersByTimeAsync(duration - 2_147_483_647 + 2);
    flushSync();
    expect(document.querySelector("fieldset")?.disabled).toBe(true);
    expect(document.body.textContent).toContain("Closed");
  });

  it("keeps the host's pending write after the row reactivates", () => {
    const component = mount(LivePoll, {
      target: document.body,
      props: { attrs, poll: poll(null), pending: true },
    });
    mounted.push(component);
    flushSync();
    expect(closeButton().disabled).toBe(true);
    component.setActive(false);
    flushSync();
    component.setActive(true);
    flushSync();
    expect(closeButton().disabled).toBe(true);
    component.setPending(false);
    flushSync();
    expect(closeButton().disabled).toBe(false);
  });

  it.each([
    ["no poll actions", { actions: false }],
    ["content mutations off", { mutations: false }],
  ])("renders read-only with %s", (_label, options) => {
    mounted.push(
      mount(LivePoll, {
        target: document.body,
        props: { attrs, poll: poll(null), ...options },
      }),
    );
    flushSync();

    expect(document.querySelector("fieldset")?.disabled).toBe(true);
    expect(settingsButton()).toBeNull();
  });

  it("discards the previous poll snapshot when an inactive document slot gets a new identity", () => {
    const component = mount(PollNode, {
      target: document.body,
      props: {
        attrs,
        polls: {
          poll: {
            ...poll(null),
            votes: [{ memberId: "author", optionId: "a", name: "Ada", imageUrl: undefined }],
          },
        },
      },
    });
    mounted.push(component);
    flushSync();
    expect(document.body.textContent).toContain("1 response");
    component.setActive(false);
    component.setAttrs({ ...attrs, id: "another-poll", question: "Where?" });
    flushSync();
    expect(document.querySelector("h3")?.textContent).toBe("Where?");
    expect(document.body.textContent).not.toContain("Ada");
    expect(document.body.textContent).not.toContain("1 response");
    component.setActive(true);
    flushSync();
    expect(document.querySelector("h3")?.textContent).toBe("Where?");
    expect(document.body.textContent).not.toContain("Ada");
  });

  it("keeps Escape and Enter in locked settings from cancelling or sending the parent draft", () => {
    const onExit = vi.fn();
    const parentKeydown = vi.fn();
    const target = document.createElement("div");
    target.addEventListener("keydown", parentKeydown);
    document.body.append(target);
    mounted.push(
      mount(LivePoll, {
        target,
        props: { attrs, poll: poll(null), editor: { onChange: vi.fn(), onExit } },
      }),
    );
    flushSync();
    target.querySelector<HTMLButtonElement>('button[aria-label="Poll settings"]')?.click();
    flushSync();
    const input = target.querySelector<HTMLButtonElement>("[data-date-time-picker-stub]");
    expect(input).not.toBeNull();
    input?.dispatchEvent(
      new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }),
    );
    input?.dispatchEvent(
      new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true }),
    );
    expect(onExit).toHaveBeenCalledOnce();
    expect(parentKeydown).not.toHaveBeenCalled();
  });
});
