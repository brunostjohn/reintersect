import type { ChainPart } from "$lib/components/agents/parts/types";
import { cleanup, fireEvent, render, screen } from "@testing-library/svelte";
import { Array } from "effect";
import { afterEach, describe, expect, it } from "vitest";
import DisclosureToggle from "./DisclosureToggle.test.svelte";
import DisclosureToggleHost from "./DisclosureToggleHost.test.svelte";
import {
  DisclosureStore,
  disclosureStore,
  nestedDisclosureKey,
  partDisclosureKey,
} from "./disclosureStore.svelte";

const SCOPE = "message-1:chain-0";
const OPEN = { open: true, whileActive: false };
const CLOSED = { open: false, whileActive: false };

const chainPart = (value: unknown) => value as ChainPart;

const toggle = () => screen.getByTestId("disclosure-toggle");

const expanded = () => toggle().getAttribute("aria-expanded");

afterEach(() => cleanup());

describe("DisclosureStore", () => {
  it("records and reads a choice for one conversation", () => {
    const store = new DisclosureStore();

    store.conversation("conversation-a").set("step", OPEN);

    expect(store.conversation("conversation-a").get("step")).toBe(OPEN);
  });

  it("keeps each conversation's choices apart", () => {
    const store = new DisclosureStore();

    store.conversation("conversation-a").set("step", OPEN);
    store.conversation("conversation-b").set("step", CLOSED);

    expect(store.conversation("conversation-a").get("step")).toBe(OPEN);
    expect(store.conversation("conversation-b").get("step")).toBe(CLOSED);
    expect(store.conversation("conversation-c").get("step")).toBeUndefined();
  });

  it("keeps sixteen conversations", () => {
    const store = new DisclosureStore();

    store.conversation("conversation-0").set("step", OPEN);
    for (const index of Array.range(1, 15)) store.conversation(`conversation-${index}`);

    expect(store.conversation("conversation-0").get("step")).toBe(OPEN);
  });

  it("evicts the least recently touched conversation past sixteen", () => {
    const store = new DisclosureStore();

    store.conversation("conversation-0").set("step", OPEN);
    for (const index of Array.range(1, 16)) store.conversation(`conversation-${index}`);

    expect(store.conversation("conversation-0").get("step")).toBeUndefined();
  });

  it("moves a touched conversation to the front", () => {
    const store = new DisclosureStore();

    store.conversation("conversation-0").set("step", OPEN);
    store.conversation("conversation-1").set("step", OPEN);
    for (const index of Array.range(2, 15)) store.conversation(`conversation-${index}`);
    store.conversation("conversation-0");
    store.conversation("conversation-16");

    expect(store.conversation("conversation-0").get("step")).toBe(OPEN);
    expect(store.conversation("conversation-1").get("step")).toBeUndefined();
  });
});

describe("disclosure keys", () => {
  it("keys a tool part by its call and any other part by its position", () => {
    const tool = chainPart({
      type: "tool-ReadFile",
      state: "output-available",
      toolCallId: "call-1",
    });
    const reasoning = chainPart({ type: "reasoning", state: "done", text: "Thinking." });

    expect(partDisclosureKey({ part: tool, partIndex: 3 })).toBe("call-1");
    expect(partDisclosureKey({ part: reasoning, partIndex: 3 })).toBe("p3");
  });

  it("nests a child under its parent and drops it without one", () => {
    expect(nestedDisclosureKey("call-1", "change-0")).toBe("call-1/change-0");
    expect(nestedDisclosureKey(undefined, "change-0")).toBeUndefined();
  });
});

describe("useDisclosure", () => {
  it("keeps an explicit choice while the owning component unmounts and remounts", async () => {
    const view = render(DisclosureToggleHost, {
      conversationId: "conversation-remount",
      scope: SCOPE,
      disclosureKey: "call-1",
    });

    expect(expanded()).toBe("false");

    await fireEvent.click(toggle());

    expect(expanded()).toBe("true");

    await view.rerender({ visible: false });

    expect(screen.queryByTestId("disclosure-toggle")).toBeNull();

    await view.rerender({ visible: true });

    expect(expanded()).toBe("true");
  });

  it("keeps an explicit choice after the conversation view remounts", async () => {
    const props = { conversationId: "conversation-return", scope: SCOPE, disclosureKey: "call-1" };
    const first = render(DisclosureToggleHost, props);

    await fireEvent.click(toggle());
    first.unmount();
    render(DisclosureToggleHost, props);

    expect(expanded()).toBe("true");
  });

  it("lets an explicit close win over an open default", async () => {
    const props = {
      conversationId: "conversation-close",
      scope: SCOPE,
      disclosureKey: "call-1",
      defaultOpen: true,
    };
    const first = render(DisclosureToggleHost, props);

    expect(expanded()).toBe("true");

    await fireEvent.click(toggle());
    first.unmount();
    render(DisclosureToggleHost, props);

    expect(expanded()).toBe("false");
  });

  it("does not carry a choice into another conversation", async () => {
    const first = render(DisclosureToggleHost, {
      conversationId: "conversation-origin",
      scope: SCOPE,
      disclosureKey: "call-1",
    });

    await fireEvent.click(toggle());
    first.unmount();
    render(DisclosureToggleHost, {
      conversationId: "conversation-elsewhere",
      scope: SCOPE,
      disclosureKey: "call-1",
    });

    expect(expanded()).toBe("false");
  });

  it("falls back to local state without a provider", async () => {
    const first = render(DisclosureToggle, { disclosureKey: "call-1" });

    await fireEvent.click(toggle());

    expect(expanded()).toBe("true");

    first.unmount();
    render(DisclosureToggle, { disclosureKey: "call-1" });

    expect(expanded()).toBe("false");
  });

  it("falls back to local state while the conversation has no id", async () => {
    const view = render(DisclosureToggleHost, { scope: SCOPE, disclosureKey: "call-1" });

    await fireEvent.click(toggle());

    expect(expanded()).toBe("true");

    await view.rerender({ visible: false });
    await view.rerender({ visible: true });

    expect(expanded()).toBe("false");
  });

  it("falls back to local state without a key", async () => {
    const view = render(DisclosureToggleHost, {
      conversationId: "conversation-unkeyed",
      scope: SCOPE,
    });

    await fireEvent.click(toggle());

    expect(expanded()).toBe("true");

    await view.rerender({ visible: false });
    await view.rerender({ visible: true });

    expect(expanded()).toBe("false");
  });
});

describe("useDisclosure while an item is active", () => {
  it("drops a choice made during the active period once the item goes inactive", async () => {
    const props = {
      conversationId: "conversation-active-drop",
      scope: SCOPE,
      disclosureKey: "call-1",
      active: true,
    };
    const view = render(DisclosureToggleHost, props);

    expect(expanded()).toBe("true");

    await fireEvent.click(toggle());
    await fireEvent.click(toggle());

    expect(expanded()).toBe("true");

    await view.rerender({ ...props, active: false });

    expect(expanded()).toBe("false");
    expect(disclosureStore.conversation("conversation-active-drop").has(`${SCOPE}/call-1`)).toBe(
      false,
    );
  });

  it("honours a choice made during the active period until it ends", async () => {
    const props = {
      conversationId: "conversation-active-close",
      scope: SCOPE,
      disclosureKey: "call-1",
      active: true,
    };
    const view = render(DisclosureToggleHost, props);

    await fireEvent.click(toggle());
    await view.rerender({ ...props, visible: false });
    await view.rerender({ ...props, visible: true });

    expect(expanded()).toBe("false");
  });

  it("keeps a choice made while inactive for the session", async () => {
    const props = {
      conversationId: "conversation-inactive-keep",
      scope: SCOPE,
      disclosureKey: "call-1",
      active: false,
    };
    const view = render(DisclosureToggleHost, props);

    await fireEvent.click(toggle());
    await view.rerender({ ...props, visible: false });
    await view.rerender({ ...props, visible: true });

    expect(expanded()).toBe("true");
  });

  it("drops a choice made while active even when the item was unmounted as it ended", async () => {
    const props = {
      conversationId: "conversation-active-away",
      scope: SCOPE,
      disclosureKey: "call-1",
      active: true,
    };
    const view = render(DisclosureToggleHost, props);

    await fireEvent.click(toggle());
    await fireEvent.click(toggle());
    await view.rerender({ ...props, visible: false });
    await view.rerender({ ...props, active: false, visible: true });

    expect(expanded()).toBe("false");
  });
});
