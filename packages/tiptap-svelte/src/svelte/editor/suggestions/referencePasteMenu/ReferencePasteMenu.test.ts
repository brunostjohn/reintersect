// @vitest-environment jsdom

import type { ExternalReferenceAttrs } from "@reintersect/tiptap/isomorphic";
import { type ComponentProps, flushSync, mount, unmount } from "svelte";
import { afterEach, describe, expect, it, vi } from "vitest";
import ReferencePasteMenu from "./ReferencePasteMenu.svelte";
import ReferencePasteSheet from "./ReferencePasteSheet.svelte";

const reference = vi.hoisted(() => ({ status: "loading", title: undefined as string | undefined }));

const uiStubs = vi.hoisted(() => {
  const create = async () => {
    const { referenceUiStub } = await import(
      "#svelte/nodes/externalReference/__test__/referenceUiStub.ts"
    );
    const { default: DrawerRoot } = await import("./DrawerRootStub.test.svelte");
    const stubs = await referenceUiStub(() => false);

    return {
      ...stubs,
      Drawer: { ...stubs.Drawer, Root: DrawerRoot },
      COMPACT_MENU_CONTENT_CLASS: "compact-menu",
    };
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

const INTEGRATION_APP_ADAPTER_KEY = Symbol.for("@reintersect/tiptap/integration-app-adapter");

const DEPLOY_URL = "https://deploys.example.com/acme/dpl_1";

const appAttrs: ExternalReferenceAttrs = {
  provider: "integration",
  identifier: "app_deploys:deployment:dpl_1",
  url: DEPLOY_URL,
  title: "deploys.example.com/acme/dpl_1",
};

const appContext = new Map<unknown, unknown>([
  [
    INTEGRATION_APP_ADAPTER_KEY,
    {
      useApp: (args: () => { appId: string } | undefined) => ({
        get current() {
          return args()?.appId === "app_deploys"
            ? { name: "Deploys", iconUrl: "https://cdn.example.com/deploys.png" }
            : undefined;
        },
      }),
    },
  ],
]);

const mounted: Array<ReturnType<typeof mount>> = [];

const highlightedRow = () =>
  document.querySelector<HTMLElement>("[data-display][data-highlighted]")?.dataset.display;

const render = (
  props: Partial<ComponentProps<typeof ReferencePasteMenu>> = {},
  context = new Map<unknown, unknown>(),
) => {
  const onChoose = vi.fn();
  const onDismiss = vi.fn();
  const menu = mount(ReferencePasteMenu, {
    target: document.body.appendChild(document.createElement("div")),
    props: { attrs, onChoose, onDismiss, ...props },
    context,
  });
  mounted.push(menu);
  flushSync();

  const press = (key: string) => {
    const handled = menu.onKeyDown({ event: new KeyboardEvent("keydown", { key }) });
    flushSync();
    return handled;
  };
  const move = (display: string, pointerType: string) => {
    const event = new MouseEvent("pointermove", { bubbles: true });
    Object.defineProperty(event, "pointerType", { value: pointerType });
    document.querySelector(`[data-display="${display}"]`)?.dispatchEvent(event);
    flushSync();
  };

  return {
    active: highlightedRow,
    highlighted: () => menu.highlighted(),
    move,
    onChoose,
    onDismiss,
    press,
  };
};

const renderSheet = (props: Partial<ComponentProps<typeof ReferencePasteSheet>> = {}) => {
  const onChoose = vi.fn();
  const onDismiss = vi.fn();
  const sheet = mount(ReferencePasteSheet, {
    target: document.body.appendChild(document.createElement("div")),
    props: { attrs, onChoose, onDismiss, ...props },
  });
  mounted.push(sheet);
  flushSync();

  const close = () => {
    document.querySelector<HTMLElement>('[data-testid="drawer-backdrop"]')?.click();
    flushSync();
  };
  const press = (key: string) => {
    const handled = sheet.onKeyDown({ event: new KeyboardEvent("keydown", { key }) });
    flushSync();
    return handled;
  };

  return {
    active: highlightedRow,
    close,
    highlighted: () => sheet.highlighted(),
    onChoose,
    onDismiss,
    press,
  };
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

  it("keeps the link on Escape and leaves Space and letters to the editor", () => {
    const { onChoose, onDismiss, press } = render();

    expect(press("x")).toBe(false);
    expect(press(" ")).toBe(false);
    expect(onChoose).not.toHaveBeenCalled();
    expect(onDismiss).not.toHaveBeenCalled();
    expect(press("Escape")).toBe(true);
    expect(onDismiss).toHaveBeenCalledOnce();
  });

  it("reports the highlighted row as the arrows move it", () => {
    const { highlighted, press } = render();

    expect(highlighted()).toBe("chip");
    press("ArrowDown");
    expect(highlighted()).toBe("block");
    press("ArrowDown");
    expect(highlighted()).toBe("link");
  });

  it("starts on the preferred row", () => {
    const { active, highlighted } = render({ preferred: "block" });

    expect(active()).toBe("block");
    expect(highlighted()).toBe("block");
  });

  it("highlights a row the mouse moves over and ignores touch", () => {
    const { active, highlighted, move } = render();

    move("link", "touch");
    expect(active()).toBe("chip");

    move("link", "mouse");
    expect(active()).toBe("link");
    expect(highlighted()).toBe("link");
  });

  it("shows the resolved title on the chip row once ready", () => {
    reference.status = "ready";
    reference.title = "How links become cards";
    render();

    expect(
      document.querySelector('[data-testid="reference-paste-chip-title"]')?.textContent,
    ).toContain("How links become cards");
  });

  it("offers an app reference with the app's icon and the member's own title", () => {
    reference.status = "ready";
    reference.title = "Deploy dpl_1";
    render({ attrs: appAttrs }, appContext);

    const chip = document.querySelector('[data-testid="reference-paste-chip-title"]');

    expect(chip?.textContent).toContain("Deploy dpl_1");
    expect(chip?.querySelector("img")?.getAttribute("src")).toBe(
      "https://cdn.example.com/deploys.png",
    );
    expect(document.querySelector('[data-display="block"]')?.textContent).toContain(
      "A full preview from Deploys",
    );
  });

  it("keeps the usual block description when the app is unknown", () => {
    render({ attrs: appAttrs });

    expect(document.querySelector('[data-display="block"]')?.textContent).toContain(
      "A full preview with live details",
    );
  });

  it("keeps the chip description while the title is loading or unknown", () => {
    render({ attrs: undefined });

    expect(document.querySelector('[data-display="chip"]')?.textContent).toContain(
      "A small tag with the title",
    );
    expect(document.querySelector('[data-testid="reference-paste-chip-title"]')).toBeNull();
  });
});

describe("ReferencePasteSheet", () => {
  it("highlights the chip row unless another row is preferred", () => {
    const { active, highlighted } = renderSheet();

    expect(active()).toBe("chip");
    expect(highlighted()).toBe("chip");
  });

  it("applies the highlighted row when the sheet is closed without a pick", () => {
    const { active, close, onChoose, onDismiss } = renderSheet({ preferred: "block" });

    expect(active()).toBe("block");
    close();

    expect(onChoose).toHaveBeenCalledExactlyOnceWith("block", "away");
    expect(onDismiss).not.toHaveBeenCalled();
  });

  it("chooses a tapped row with the pointer", () => {
    const { close, onChoose } = renderSheet();

    document.querySelector<HTMLElement>('[data-display="link"]')?.click();
    close();

    expect(onChoose).toHaveBeenCalledExactlyOnceWith("link", "pointer");
  });

  it("keeps the link on Escape", () => {
    const { close, onChoose, onDismiss, press } = renderSheet();

    expect(press("x")).toBe(false);
    expect(press("Escape")).toBe(true);
    close();

    expect(onDismiss).toHaveBeenCalledOnce();
    expect(onChoose).not.toHaveBeenCalled();
  });
});
