import type { ComponentProps } from "svelte";
import { createRawSnippet, flushSync, mount, unmount } from "svelte";
import { afterEach, describe, expect, it, vi } from "vitest";
import ContextQuoteCard from "./ContextQuoteCard.svelte";

const { capture, chipProps, phone } = vi.hoisted(() => ({
  capture: vi.fn(),
  chipProps: [] as Record<string, unknown>[],
  phone: { current: false },
}));

vi.mock("$lib/analytics", () => ({ analytics: { capture } }));
vi.mock("$app/paths", () => ({ resolve: (path: string) => path }));
vi.mock("@reintersect/ui", async () => {
  const { default: Primitive } = await import(
    "$lib/components/teams/postView/ReferencePrimitive.test.svelte"
  );

  return {
    cn: (...values: unknown[]) => values.filter(Boolean).join(" "),
    useIsPhone: () => phone,
    HoverCard: { Root: Primitive, Content: Primitive, Trigger: Primitive },
    Drawer: { Root: Primitive, Content: Primitive, Title: Primitive },
  };
});
vi.mock("@reintersect/tiptap-svelte", async () => {
  const { default: Primitive } = await import(
    "$lib/components/teams/postView/ReferencePrimitive.test.svelte"
  );
  const RecordingChip = (...args: Parameters<typeof Primitive>) => {
    chipProps.push({ ...args[1] });
    return Primitive(...args);
  };

  return { ReferenceChip: RecordingChip };
});

type CardProps = ComponentProps<typeof ContextQuoteCard>;

const APP = "https://app.reintersect.com";
const RECAP = `${APP}/circles/launch/conversation/post-1/call/call-1/summary`;
const CONVERSATION = `${APP}/circles/launch/conversation/post-12`;

const trigger = createRawSnippet<[Record<string, unknown>]>(() => ({
  render: () => "<a href='#row'>Row</a>",
}));

const mounted: Array<() => Promise<void>> = [];

const render = (props: Partial<CardProps> & Pick<CardProps, "href">) => {
  const onopen = vi.fn();
  const target = document.createElement("div");
  document.body.append(target);
  const component = mount(ContextQuoteCard, {
    target,
    props: { quote: "Ship it Thursday.", label: "What was said", onopen, trigger, ...props },
  });
  flushSync();

  mounted.push(async () => {
    await unmount(component);
    target.remove();
  });

  return { onopen, target };
};

afterEach(async () => {
  for (const dispose of mounted.splice(0)) await dispose();
  chipProps.length = 0;
  capture.mockClear();
  phone.current = false;
});

describe("ContextQuoteCard", () => {
  it("shows a call citation as a call reference chip", () => {
    const { target } = render({ href: RECAP });

    expect(chipProps).toHaveLength(1);
    expect(chipProps[0]).toMatchObject({
      attrs: { provider: "reintersect", identifier: "call:call-1", url: RECAP, title: null },
      size: "compact",
    });
    expect(target.querySelector("figcaption a")).toBeNull();
  });

  it("shows a conversation citation as a conversation reference chip", () => {
    render({ href: CONVERSATION });

    expect(chipProps[0]).toMatchObject({
      attrs: { provider: "reintersect", identifier: "post:post-12", url: CONVERSATION },
    });
  });

  it("keeps the transcript link for a citation of one turn, so it opens at that turn", () => {
    const href = `${RECAP}?source=citation&segment=14`;
    const { target } = render({ href });
    const link = target.querySelector<HTMLAnchorElement>("figcaption a");

    expect(chipProps).toHaveLength(0);
    expect(link?.getAttribute("href")).toBe(href);
    expect(link?.textContent).toContain("Open in transcript");
  });

  it("keeps the caller's source for a link the primitive cannot classify", () => {
    const href = `${APP}/circles/launch`;
    const { target } = render({
      href,
      source: { kind: "conversation", label: "Open the conversation" },
    });

    expect(chipProps).toHaveLength(0);
    expect(target.querySelector("figcaption a")?.textContent).toContain("Open the conversation");
  });

  it("names a conversation link without a source instead of calling it a transcript", () => {
    const href = `${CONVERSATION}#reply-reply-3`;
    const { target } = render({ href });

    expect(target.querySelector("figcaption a")?.textContent).toContain("Open the conversation");
  });

  it("renders no source line without a link", () => {
    const { target } = render({ href: null });

    expect(target.querySelector("figcaption")).toBeNull();
    expect(chipProps).toHaveLength(0);
  });

  it("counts a click through the source line as opening it", () => {
    const { onopen, target } = render({ href: `${RECAP}?segment=14` });

    target.querySelector("figcaption")?.dispatchEvent(new MouseEvent("click", { bubbles: true }));

    expect(onopen).toHaveBeenCalledTimes(1);
  });

  it("does not count a tap that only opens the reference preview", () => {
    phone.current = true;
    const { onopen, target } = render({ href: RECAP });

    target.addEventListener("click", (event) => event.preventDefault(), { capture: true });
    target
      .querySelector("figcaption")
      ?.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }));

    expect(onopen).not.toHaveBeenCalled();
  });

  it("captures the reference preview opening", () => {
    render({ href: RECAP });

    const onOpen = chipProps[0]?.onOpen as (() => void) | undefined;

    onOpen?.();

    expect(capture).toHaveBeenCalledWith("reference_preview_opened", {
      provider: "reintersect",
      opened_from: "chip",
    });
  });
});
