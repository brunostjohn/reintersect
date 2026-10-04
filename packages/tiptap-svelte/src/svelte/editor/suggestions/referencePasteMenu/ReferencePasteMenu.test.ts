// @vitest-environment jsdom

import type { ExternalReferenceAttrs } from "@reintersect/tiptap/isomorphic";
import { type ComponentProps, flushSync, mount, unmount } from "svelte";
import { afterEach, describe, expect, it, vi } from "vitest";
import ReferencePasteMenu from "./ReferencePasteMenu.svelte";

const reference = vi.hoisted(() => ({ status: "loading", title: undefined as string | undefined }));

const uiStubs = vi.hoisted(() => {
  const create = async () => {
    const { referenceUiStub } = await import(
      "#svelte/nodes/externalReference/__test__/referenceUiStub.ts"
    );

    return { ...(await referenceUiStub(() => false)), COMPACT_MENU_CONTENT_CLASS: "compact-menu" };
  };
  const cache: { stubs?: Promise<Awaited<ReturnType<typeof create>>> } = {};

  return () => (cache.stubs ??= Promise.resolve(create()));
});

vi.mock("@reintersect/ui", () => uiStubs());

vi.mock("#svelte/nodes/externalReference/ReferenceGlyph.svelte", async () => ({
  default: (await import("#svelte/nodes/externalReference/Primitive.test.svelte")).default,
}));

vi.mock("#svelte/nodes/externalReference/useConnectorReference.svelte.ts", () => ({
  useConnectorReference: () => ({
    get status() {
      return reference.status;
    },
    get recordTitle() {
      return reference.title;
    },
    details: undefined,
  }),
}));

const attrs: ExternalReferenceAttrs = {
  provider: "web",
  identifier: "https://example.com/articles/links",
  url: "https://example.com/articles/links",
  title: null,
};

const mounted: Array<ReturnType<typeof mount>> = [];

const render = (props: Partial<ComponentProps<typeof ReferencePasteMenu>> = {}) => {
  const onChoose = vi.fn();
  const onDismiss = vi.fn();
  const menu = mount(ReferencePasteMenu, {
    target: document.body.appendChild(document.createElement("div")),
    props: { attrs, onChoose, onDismiss, ...props },
  });
  mounted.push(menu);
  flushSync();

  const press = (key: string) => {
    const handled = menu.onKeyDown({ event: new KeyboardEvent("keydown", { key }) });
    flushSync();
    return handled;
  };
  const active = () =>
    document.querySelector<HTMLElement>("[data-display][data-highlighted]")?.dataset.display;

  return { active, onChoose, onDismiss, press };
};

afterEach(async () => {
  await Promise.all(mounted.splice(0).map((component) => unmount(component)));
  document.body.replaceChildren();
  reference.status = "loading";
  reference.title = undefined;
});

describe("ReferencePasteMenu", () => {
  it("offers link, chip and block with chip active", () => {
    const { active } = render();
    const menu = document.querySelector('[data-testid="reference-paste-menu"]');

    expect(menu?.getAttribute("role")).toBe("menu");
    expect(menu?.getAttribute("aria-label")).toBe("Paste link as");
    expect(
      [...document.querySelectorAll<HTMLElement>("[data-display]")].map(
        (row) => row.dataset.display,
      ),
    ).toEqual(["link", "chip", "block"]);
    expect(active()).toBe("chip");
  });

  it("moves with the arrows and wraps at both ends", () => {
    const { active, press } = render();

    expect(press("ArrowDown")).toBe(true);
    expect(active()).toBe("block");
    press("ArrowDown");
    expect(active()).toBe("link");
    press("ArrowUp");
    expect(active()).toBe("block");
  });

  it.each(["Enter", "Tab"])("chooses the active row with %s", (key) => {
    const { onChoose, press } = render();

    expect(press(key)).toBe(true);
    expect(onChoose).toHaveBeenCalledExactlyOnceWith("chip", "keyboard");
  });

  it("chooses a clicked row with the pointer", () => {
    const { onChoose } = render();

    document.querySelector<HTMLElement>('[data-display="block"]')?.click();

    expect(onChoose).toHaveBeenCalledExactlyOnceWith("block", "pointer");
  });

  it("dismisses on Escape and lets other keys through", () => {
    const { onDismiss, press } = render();

    expect(press("x")).toBe(false);
    expect(press("Escape")).toBe(true);
    expect(onDismiss).toHaveBeenCalledExactlyOnceWith("escape");
  });

  it("shows the resolved title on the chip row once ready", () => {
    reference.status = "ready";
    reference.title = "How links become cards";
    render();

    expect(
      document.querySelector('[data-testid="reference-paste-chip-title"]')?.textContent,
    ).toContain("How links become cards");
  });

  it("keeps the chip description while the title is loading or unknown", () => {
    render({ attrs: undefined });

    expect(document.querySelector('[data-display="chip"]')?.textContent).toContain(
      "A small tag with the title",
    );
    expect(document.querySelector('[data-testid="reference-paste-chip-title"]')).toBeNull();
  });
});
