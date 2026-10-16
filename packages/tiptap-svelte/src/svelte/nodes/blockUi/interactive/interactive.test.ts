// @vitest-environment jsdom

import type { ComponentProps } from "svelte";
import type {
  DispatchOutcome,
  IntegrationBlockActionsAdapter,
  IntegrationBlockDataAdapter,
  IntegrationBlockViewerValue,
} from "#svelte/nodes/blockUi/context/index.ts";
import { m } from "@reintersect/copy/messages";
import { flushSync, mount, unmount } from "svelte";
import { toast } from "svelte-sonner";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { BLOCK_UI_INSET_FOCUS_RING_CLASS } from "#svelte/nodes/blockUi/primitives/visual.ts";
import Harness from "./BlockUiInteractiveHarness.test.svelte";
import { AUDIENCE_ZONE, HIDDEN_ZONE, MAINTAINER_SLOTS } from "./stories/storyActionTrees.ts";
import { actions, block, button, choice, choiceGroup, line, node } from "./stories/storyTrees.ts";

vi.mock("@reintersect/ui/clipboard", () => ({
  copyTextToClipboard: vi.fn(() => Promise.resolve()),
}));

vi.mock("svelte-sonner", async (importOriginal) => {
  const actual = await importOriginal<typeof import("svelte-sonner")>();

  return {
    ...actual,
    toast: Object.assign(vi.fn(), { ...actual.toast, success: vi.fn(), error: vi.fn() }),
  };
});

const mounted: Array<ReturnType<typeof mount>> = [];

const actionsAdapter = (outcome: DispatchOutcome = { status: "completed" }) => ({
  dispatch: vi.fn<IntegrationBlockActionsAdapter["dispatch"]>(() => Promise.resolve(outcome)),
  setViewerValue: vi.fn<IntegrationBlockActionsAdapter["setViewerValue"]>(),
  reopen: vi.fn<IntegrationBlockActionsAdapter["reopen"]>(),
  searchOptions: vi.fn<IntegrationBlockActionsAdapter["searchOptions"]>(() =>
    Promise.resolve({ status: "completed", options: [] }),
  ),
});

const dataAdapter = (
  viewerValues: ReadonlyArray<IntegrationBlockViewerValue>,
): IntegrationBlockDataAdapter => {
  const settled =
    <T>(current: T) =>
    () => ({
      current,
      status: "complete" as const,
      stale: false,
      error: undefined,
      details: { source: "static" as const },
    });

  return {
    viewer: { memberId: "viewer", name: "Viewer", imageUrl: undefined },
    useBlock: settled(null),
    useViewerValues: settled(viewerValues),
    useTallies: settled([]),
  };
};

const loadingTallies = (): IntegrationBlockDataAdapter => ({
  ...dataAdapter([]),
  useTallies: () => ({
    current: undefined,
    status: "loading" as const,
    stale: false,
    error: undefined,
    details: { source: "static" as const },
  }),
});

const show = (props: ComponentProps<typeof Harness>) => {
  mounted.push(mount(Harness, { target: document.body, props }));
  flushSync();
};

const buttonNamed = (name: string) =>
  [...document.querySelectorAll<HTMLElement>("button, a")].find((element) =>
    element.textContent?.includes(name),
  );

const menuItemNamed = (name: string) =>
  [...document.querySelectorAll<HTMLElement>('[role="menuitem"]')].find((element) =>
    element.textContent?.includes(name),
  );

const openMenu = async (trigger: HTMLElement | null | undefined, item: string) => {
  trigger?.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
  await vi.waitFor(() => expect(menuItemNamed(item)).toBeDefined());
};

const copiedStatuses = () =>
  [...document.querySelectorAll('[role="status"]')].filter((element) =>
    element.textContent?.includes(m.common_status_copied()),
  );

class ResizeObserverStub {
  observe() {
    return undefined;
  }

  unobserve() {
    return undefined;
  }

  disconnect() {
    return undefined;
  }
}

const widthOf = (element: Element) => (element.textContent?.trim().length ?? 0) * 8;

class ClampingResizeObserver implements ResizeObserver {
  readonly #callback: ResizeObserverCallback;

  constructor(callback: ResizeObserverCallback) {
    this.#callback = callback;
  }

  observe() {
    this.#callback([], this);
  }

  unobserve() {
    return undefined;
  }

  disconnect() {
    return undefined;
  }
}

const stubClamping = () => {
  const scrollHeight = Object.getOwnPropertyDescriptor(Element.prototype, "scrollHeight");
  const clientHeight = Object.getOwnPropertyDescriptor(Element.prototype, "clientHeight");

  Object.defineProperty(Element.prototype, "scrollHeight", { configurable: true, get: () => 100 });
  Object.defineProperty(Element.prototype, "clientHeight", { configurable: true, get: () => 20 });
  vi.stubGlobal("ResizeObserver", ClampingResizeObserver);

  return () => {
    if (scrollHeight) Object.defineProperty(Element.prototype, "scrollHeight", scrollHeight);
    if (clientHeight) Object.defineProperty(Element.prototype, "clientHeight", clientHeight);
    vi.stubGlobal("ResizeObserver", ResizeObserverStub);
  };
};

const stubLayout = () => {
  const offsetWidth = Object.getOwnPropertyDescriptor(HTMLElement.prototype, "offsetWidth");
  const clientWidth = Object.getOwnPropertyDescriptor(Element.prototype, "clientWidth");

  Object.defineProperty(HTMLElement.prototype, "offsetWidth", {
    configurable: true,
    get(this: HTMLElement) {
      return widthOf(this);
    },
  });
  Object.defineProperty(Element.prototype, "clientWidth", {
    configurable: true,
    get: () => 200,
  });

  return () => {
    if (offsetWidth) Object.defineProperty(HTMLElement.prototype, "offsetWidth", offsetWidth);
    if (clientWidth) Object.defineProperty(Element.prototype, "clientWidth", clientWidth);
  };
};

beforeAll(() => {
  Object.defineProperty(window, "matchMedia", {
    configurable: true,
    value: (media: string) => ({
      media,
      matches: false,
      onchange: null,
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
      dispatchEvent: () => false,
    }),
  });
  vi.stubGlobal("ResizeObserver", ResizeObserverStub);
});

afterEach(() => {
  for (const component of mounted.splice(0)) unmount(component);
  document.body.innerHTML = "";
  vi.clearAllMocks();
});

const POLL = block(
  "Team demo",
  choiceGroup(
    { input: "slot", label: "When?", appearance: "list", scope: "viewer", results: "none" },
    choice("monday", "Monday"),
    choice("friday", "Friday"),
  ),
);

const DEPLOY = block(
  "Deploy",
  actions(button({ buttonType: "action", label: "Roll back", action: { ref: "a1" } })),
);

const FORM = block(
  "Deadline",
  node("uiForm", { action: { ref: "a2" } }, [
    node("uiTextInput", { input: "reason", label: "Reason", required: true }),
    actions(button({ buttonType: "submit", label: "Save" })),
  ]),
);

const FORM_AND_ZONE = block(
  "Deadline",
  node("uiForm", { action: { ref: "a2" } }, [
    node("uiTextInput", { input: "reason", label: "Reason", required: true }),
    actions(button({ buttonType: "submit", label: "Move deadline" })),
  ]),
  actions(
    button({ buttonType: "action", label: "Keep Friday", action: { ref: "a3" } }),
    button({ buttonType: "link", label: "Open the train", href: "https://example.com/train" }),
  ),
);

const DESTRUCTIVE = block(
  "Deploy",
  actions(
    button({
      buttonType: "action",
      label: "Roll back",
      intent: "destructive",
      action: { ref: "a1" },
      confirm: { title: "Roll back web v2.4.0?" },
    }),
    button({ buttonType: "action", label: "Promote", action: { ref: "a2" } }),
  ),
);

const MENU_ITEM = (label: string) => node("uiMenuItem", { itemType: "copy", label, copy: label });

const STRAY_SEPARATORS = block(
  "Incident",
  actions(
    node("uiMenu", { label: "Incident actions" }, [
      node("uiMenuSeparator"),
      MENU_ITEM("Copy id"),
      node("uiMenuSeparator"),
      node("uiMenuSeparator"),
      MENU_ITEM("Copy link"),
      node("uiMenuSeparator"),
    ]),
  ),
);

const COPIES = block(
  "Incident",
  actions(
    button({ buttonType: "copy", label: "Copy deploy id", copy: "dpl_1" }),
    node("uiMenu", { label: "Incident actions" }, [MENU_ITEM("Copy id"), MENU_ITEM("Copy link")]),
  ),
);

const EVERY_CONTROL = block(
  "Release",
  POLL.content[0] ?? line("Missing poll"),
  node("uiToggle", { input: "notify", label: "Notify me", scope: "viewer" }),
  FORM.content[0] ?? line("Missing form"),
  DESTRUCTIVE.content[0] ?? line("Missing zone"),
);

const tab = (label: string) => node("uiTab", { label }, [line(`${label} panel`)]);

const TABS = block(
  "Release",
  node("uiTabs", { label: "Release details" }, [
    tab("Overview"),
    tab("Checks"),
    tab("Files changed"),
    tab("Deployments"),
  ]),
);

const HOST_POLL = block(
  "Team demo",
  choiceGroup(
    { input: "slot", label: "When?", appearance: "list", scope: "viewer", results: "host" },
    choice("monday", "Monday"),
    choice("friday", "Friday"),
  ),
);

const SEGMENTED_FIVE = block(
  "Release train",
  choiceGroup(
    { input: "train", label: "Train", appearance: "segmented", scope: "viewer", results: "none" },
    choice("mon", "Monday"),
    choice("tue", "Tuesday"),
    choice("wed", "Wednesday"),
    choice("thu", "Thursday"),
    choice("fri", "Friday"),
  ),
);

const DESCRIBED = block(
  "Onboarding",
  choiceGroup(
    { input: "focus", label: "Focus", appearance: "list", scope: "viewer", results: "none" },
    choice("tools", "Connecting tools", {
      description: "GitHub, Linear and Google Calendar come up most often.",
    }),
    choice("invites", "Inviting teammates"),
  ),
);

const RESULTS = block(
  "Survey",
  choiceGroup(
    {
      input: "rating",
      label: "How did it go?",
      appearance: "list",
      scope: "viewer",
      results: "integration",
    },
    choice("good", "Good", { count: 3 }),
    choice("bad", "Bad", { count: 1 }),
  ),
);

describe("interactive block UI components", () => {
  it("keeps menu separators only between two groups of items", async () => {
    show({ tree: STRAY_SEPARATORS, actions: actionsAdapter() });
    await openMenu(buttonNamed("Incident actions"), "Copy link");

    expect(document.querySelectorAll('[role="separator"]')).toHaveLength(1);
  });

  it("writes the viewer's choice as an own viewer value", () => {
    const adapter = actionsAdapter();

    show({ tree: POLL, actions: adapter, data: dataAdapter([]) });
    document.querySelector<HTMLInputElement>('input[value="friday"]')?.click();

    expect(adapter.setViewerValue).toHaveBeenCalledWith({
      blockId: "block",
      input: "slot",
      value: ["friday"],
    });
  });

  it("shows the viewer's own stored choice", () => {
    show({
      tree: POLL,
      actions: actionsAdapter(),
      data: dataAdapter([{ input: "slot", value: ["monday"] }]),
    });

    expect(document.querySelector<HTMLInputElement>('input[value="monday"]')?.checked).toBe(true);
    expect(document.querySelector<HTMLInputElement>('input[value="friday"]')?.checked).toBe(false);
  });

  it("dispatches an action with the block revision and reports a failure", async () => {
    const adapter = actionsAdapter({ status: "failed", reason: "unavailable" });

    show({ tree: DEPLOY, actions: adapter });
    buttonNamed("Roll back")?.click();

    expect(adapter.dispatch).toHaveBeenCalledWith({
      blockId: "block",
      revision: 7,
      ref: "a1",
      input: undefined,
    });
    await vi.waitFor(() =>
      expect(document.body.textContent).toContain(
        "The app isn't responding. Try again in a moment.",
      ),
    );
  });

  it("does not dispatch while the viewer cannot act", () => {
    const adapter = actionsAdapter();

    show({ tree: DEPLOY, actions: adapter, mode: { kind: "cannot-act", reason: "Read only" } });
    buttonNamed("Roll back")?.click();

    expect(adapter.dispatch).not.toHaveBeenCalled();
    expect(buttonNamed("Roll back")?.getAttribute("aria-disabled")).toBe("true");
    expect(document.body.textContent).toContain("Read only");
  });

  it("validates required fields before submitting the form values", async () => {
    const adapter = actionsAdapter();

    show({ tree: FORM, actions: adapter });
    buttonNamed("Save")?.click();
    await vi.waitFor(() => expect(document.body.textContent).toContain("Fill in this field."));

    expect(adapter.dispatch).not.toHaveBeenCalled();

    const input = document.querySelector<HTMLInputElement>("input");

    if (!input) throw new Error("missing text input");
    input.value = "Waiting on legal";
    input.dispatchEvent(new Event("input", { bubbles: true }));
    flushSync();
    buttonNamed("Save")?.click();

    await vi.waitFor(() =>
      expect(adapter.dispatch).toHaveBeenCalledWith({
        blockId: "block",
        revision: 7,
        ref: "a2",
        input: { reason: "Waiting on legal" },
      }),
    );
  });
});

describe("primary actions", () => {
  it("gives the root zone the only primary when a form sits beside it", () => {
    show({ tree: FORM_AND_ZONE, actions: actionsAdapter() });

    const primaries = document.querySelectorAll('[data-role="primary"]');

    expect(primaries).toHaveLength(1);
    expect(primaries[0]?.textContent).toContain("Keep Friday");
    expect(buttonNamed("Move deadline")?.dataset.role).toBe("secondary");
    expect(buttonNamed("Open the train")?.dataset.role).toBe("secondary");
  });

  it("makes a lone form's submit the primary", () => {
    show({ tree: FORM, actions: actionsAdapter() });

    expect(document.querySelectorAll('[data-role="primary"]')).toHaveLength(1);
    expect(buttonNamed("Save")?.dataset.role).toBe("primary");
  });

  it("gives the primary to the first button the viewer can see", () => {
    show({ tree: AUDIENCE_ZONE, actions: actionsAdapter() });

    expect(buttonNamed("Merge")).toBeUndefined();
    expect(buttonNamed("Open pull request")?.dataset.role).toBe("primary");
  });

  it("lets a maintainer's slot button take the primary", () => {
    show({ tree: AUDIENCE_ZONE, actions: actionsAdapter(), slots: MAINTAINER_SLOTS });

    expect(buttonNamed("Merge")?.dataset.role).toBe("primary");
    expect(buttonNamed("Open pull request")?.dataset.role).toBe("secondary");
  });

  it("renders nothing for a zone whose buttons are all hidden", () => {
    show({ tree: HIDDEN_ZONE, actions: actionsAdapter() });

    expect(document.querySelector('[data-type="uiActions"]')).toBeNull();
  });
});

describe("destructive actions", () => {
  it("never makes a destructive action primary and draws it with the danger outline", () => {
    show({ tree: DESTRUCTIVE, actions: actionsAdapter() });

    const rollBack = buttonNamed("Roll back");

    expect(rollBack?.dataset.role).toBe("destructive");
    expect(rollBack?.className).toContain("text-tone-danger");
    expect(rollBack?.className).toContain("border-destructive/40");
    expect(buttonNamed("Promote")?.dataset.role).toBe("primary");
  });

  it("confirms with the trigger's label and focuses Cancel first", async () => {
    const adapter = actionsAdapter();

    show({ tree: DESTRUCTIVE, actions: adapter });
    buttonNamed("Roll back")?.click();

    const dialog = await vi.waitFor(() => {
      const element = document.querySelector<HTMLElement>('[role="alertdialog"]');

      if (!element) throw new Error("confirm dialog did not open");
      return element;
    });
    const confirm = dialog.querySelector<HTMLElement>('[data-intent="destructive"]');

    expect(confirm?.textContent?.trim()).toBe("Roll back");
    expect(adapter.dispatch).not.toHaveBeenCalled();
    await vi.waitFor(() =>
      expect(document.activeElement?.textContent?.trim()).toBe(m.common_actions_cancel()),
    );
  });
});

describe("control states", () => {
  it("renders no disabled control while the viewer can act", () => {
    show({ tree: EVERY_CONTROL, actions: actionsAdapter(), data: dataAdapter([]) });

    expect(
      document.querySelectorAll('[disabled], [aria-disabled="true"], [data-disabled]'),
    ).toHaveLength(0);
  });

  it("confirms a copy button inline instead of with a success toast", async () => {
    show({ tree: COPIES, actions: actionsAdapter() });

    expect(copiedStatuses()).toHaveLength(0);
    buttonNamed("Copy deploy id")?.click();
    await vi.waitFor(() => expect(copiedStatuses()).toHaveLength(1));

    expect(toast.success).not.toHaveBeenCalled();
  });

  it("confirms a menu copy inline instead of with a success toast", async () => {
    show({ tree: COPIES, actions: actionsAdapter() });

    await openMenu(buttonNamed("Incident actions"), "Copy link");
    menuItemNamed("Copy link")?.click();
    await vi.waitFor(() => expect(copiedStatuses()).toHaveLength(1));

    expect(toast.success).not.toHaveBeenCalled();
  });

  it("falls back from segmented to a list for five options", () => {
    show({ tree: SEGMENTED_FIVE, actions: actionsAdapter(), data: dataAdapter([]) });

    expect(
      document.querySelector<HTMLElement>('[data-type="uiChoiceGroup"]')?.dataset.appearance,
    ).toBe("list");
  });

  it("keeps a choice's description and its Show more outside the option label", async () => {
    const restore = stubClamping();

    try {
      const adapter = actionsAdapter();

      show({ tree: DESCRIBED, actions: adapter, data: dataAdapter([]) });

      const input = document.querySelector<HTMLInputElement>('input[value="tools"]');
      const showMore = await vi.waitFor(() => {
        const element = buttonNamed(m.integration_blocks_frame_show_more());

        if (!element) throw new Error("Show more did not render");
        return element;
      });
      const description = document.getElementById(input?.getAttribute("aria-describedby") ?? "");

      expect(input?.labels).toHaveLength(1);
      expect(input?.labels?.[0]?.textContent?.trim()).toBe("Connecting tools");
      expect(showMore.closest("label")).toBeNull();
      expect(description?.textContent).toContain("GitHub, Linear and Google Calendar");

      showMore.click();
      flushSync();

      expect(input?.checked).toBe(false);
      expect(adapter.setViewerValue).not.toHaveBeenCalled();
    } finally {
      restore();
    }
  });

  it("reserves the respondents row and counts while host tallies load", () => {
    show({ tree: HOST_POLL, actions: actionsAdapter(), data: loadingTallies() });

    const group = document.querySelector<HTMLElement>('[data-type="uiChoiceGroup"]');
    const respondents = group?.querySelector<HTMLElement>(".min-h-7 > span");

    expect(respondents?.classList.contains("invisible")).toBe(true);
    expect(respondents?.getAttribute("aria-hidden")).toBe("true");
  });

  it("derives each result bar from the counts", () => {
    show({ tree: RESULTS, actions: actionsAdapter(), data: dataAdapter([]) });

    const fills = [...document.querySelectorAll<HTMLElement>('[style*="scaleX"]')].map(
      (element) => element.style.transform,
    );

    expect(fills).toEqual(["scaleX(0.75)", "scaleX(0.25)"]);
  });
});

describe("tabs", () => {
  it("moves tabs that don't fit into More and keeps the selected tab visible", async () => {
    const restore = stubLayout();

    try {
      show({ tree: TABS, actions: actionsAdapter() });

      const tabNames = () =>
        [...document.querySelectorAll('[role="tab"]')].map((element) =>
          element.textContent?.trim(),
        );

      await vi.waitFor(() => expect(tabNames()).toEqual(["Overview", "Checks"]));

      const more = document.querySelector<HTMLElement>(
        `[aria-label="${m.integration_blocks_interactive_tabs_more_label({ count: 2 })}"]`,
      );

      expect(more).not.toBeNull();
      await openMenu(more, "Deployments");
      menuItemNamed("Deployments")?.click();

      await vi.waitFor(() => expect(tabNames()).toEqual(["Overview", "Deployments"]));
      expect(document.querySelector('[role="tab"][data-state="active"]')?.textContent?.trim()).toBe(
        "Deployments",
      );
    } finally {
      restore();
    }
  });

  it("draws the tab focus ring inside the trigger so nothing clips it", () => {
    show({ tree: TABS, actions: actionsAdapter() });

    const trigger = document.querySelector<HTMLElement>('[role="tab"]');

    for (const token of BLOCK_UI_INSET_FOCUS_RING_CLASS.split(" ")) {
      expect(trigger?.classList.contains(token)).toBe(true);
    }
    expect(document.querySelector('[role="tablist"]')?.className).not.toContain("overflow");
  });
});
