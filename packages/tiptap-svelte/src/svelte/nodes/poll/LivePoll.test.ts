// @vitest-environment jsdom

import type { PollAttrs } from "@reintersect/tiptap/isomorphic";
import { mutators } from "@reintersect/zero";
import { QueryClient } from "@tanstack/svelte-query";
import { flushSync, mount, unmount } from "svelte";
import { afterEach, describe, expect, it, vi } from "vitest";
import LivePoll from "./LivePollHarness.test.svelte";
import PollNode from "./PollNodeHarness.test.svelte";

vi.mock("@reintersect/ui", async () => ({
  Button: (await import("#svelte/nodes/image/gallery/ButtonStub.test.svelte")).default,
  Checkbox: (await import("bits-ui")).Checkbox.Root,
  DateTimePicker: (await import("./DateTimePickerStub.test.svelte")).default,
  FacehashAvatar: (await import("#svelte/nodes/externalReference/Primitive.test.svelte")).default,
  cn: (...classes: ReadonlyArray<unknown>) => classes.filter(Boolean).join(" "),
  syncShimmerPhase: () => undefined,
}));

const { readQuery } = vi.hoisted(() => ({ readQuery: vi.fn() }));

vi.mock("@reintersect/zero-svelte", () => ({
  useZero: () => ({ context: { memberId: "author" } }),
  useZeroQuery: readQuery,
  createUseZeroMutation: () => () => ({ isPending: false, mutate: vi.fn() }),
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
const client = new QueryClient({
  defaultOptions: { mutations: { retry: false, gcTime: Infinity } },
});
const finishImmediately = () => {
  const animation = { onfinish: null as (() => void) | null, cancel: () => undefined };
  queueMicrotask(() => animation.onfinish?.());
  return animation as unknown as Animation;
};
Element.prototype.animate ??= finishImmediately;

const mounted: Array<ReturnType<typeof mount>> = [];
const result = (closesAt: number | null) => ({
  current: {
    ...attrs,
    closesAt,
    firstVotedAt: 1,
    closedAt: null,
    createdByMemberId: "author",
    votes: [],
  },
  error: undefined,
  notFound: false,
});

const closeButton = () => {
  if (!document.querySelector("[data-date-time-picker-stub]")) {
    document.querySelector<HTMLButtonElement>('button[aria-label="Poll settings"]')?.click();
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
  client.clear();
  vi.useRealTimers();
});

describe("live polls", () => {
  it("reschedules a deadline beyond the browser timer limit", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(1000);
    const duration = 31 * 86_400_000;
    readQuery.mockReturnValue(result(Date.now() + duration));
    mounted.push(mount(LivePoll, { target: document.body, props: { attrs, client } }));
    flushSync();
    await vi.advanceTimersByTimeAsync(2_147_483_647);
    flushSync();
    expect(document.querySelector("fieldset")?.disabled).toBe(false);
    await vi.advanceTimersByTimeAsync(duration - 2_147_483_647 + 2);
    flushSync();
    expect(document.querySelector("fieldset")?.disabled).toBe(true);
    expect(document.body.textContent).toContain("Closed");
  });

  it("keeps an unresolved vote pending after the row reactivates", async () => {
    readQuery.mockReturnValue(result(null));
    const server = Promise.withResolvers<void>();
    const mutation = client.getMutationCache().build(client, {
      mutationFn: (_variables: { mutatorName: string; args: { pollId: string } }) => server.promise,
    });
    const execution = mutation.execute({
      mutatorName: mutators.poll.setResponse.mutatorName,
      args: { pollId: attrs.id },
    });
    const component = mount(LivePoll, { target: document.body, props: { attrs, client } });
    mounted.push(component);
    flushSync();
    expect(closeButton().disabled).toBe(true);
    component.setActive(false);
    flushSync();
    component.setActive(true);
    flushSync();
    expect(closeButton().disabled).toBe(true);
    server.resolve();
    await execution;
    await vi.waitFor(() => expect(closeButton().disabled).toBe(false));
  });

  it("discards the previous poll snapshot when an inactive document slot gets a new identity", () => {
    const original = result(null);
    readQuery.mockReturnValue({
      ...original,
      current: {
        ...original.current,
        votes: [{ memberId: "author", optionId: "a", member: { user: { name: "Ada" } } }],
      },
    });
    const component = mount(PollNode, { target: document.body, props: { attrs, client } });
    mounted.push(component);
    flushSync();
    expect(document.body.textContent).toContain("1 response");
    component.setActive(false);
    component.setAttrs({ ...attrs, id: "another-poll", question: "Where?" });
    flushSync();
    expect(document.querySelector("h3")?.textContent).toBe("Where?");
    expect(document.body.textContent).not.toContain("Ada");
    expect(document.body.textContent).not.toContain("1 response");
    readQuery.mockReturnValue({ current: undefined, error: undefined, notFound: false });
    component.setActive(true);
    flushSync();
    expect(document.querySelector("h3")?.textContent).toBe("Where?");
    expect(document.body.textContent).not.toContain("Ada");
  });

  it("keeps Escape and Enter in locked settings from cancelling or sending the parent draft", () => {
    readQuery.mockReturnValue(result(null));
    const onExit = vi.fn();
    const parentKeydown = vi.fn();
    const target = document.createElement("div");
    target.addEventListener("keydown", parentKeydown);
    document.body.append(target);
    mounted.push(
      mount(LivePoll, { target, props: { attrs, client, editor: { onChange: vi.fn(), onExit } } }),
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
