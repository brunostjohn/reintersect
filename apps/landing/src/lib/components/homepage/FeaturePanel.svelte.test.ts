import type { FeatureSelection } from "./feature-types";
import { cleanup, fireEvent, render, waitFor } from "@testing-library/svelte";
import { tick } from "svelte";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import FeaturePanel from "./FeaturePanel.svelte";
import { FEATURES } from "./features";

type MockSnippet = (anchor: Node) => void;

interface MockRootProps {
  open?: boolean;
  onOpenChange?: (value: boolean) => void;
  children?: MockSnippet;
}

interface MockContentProps {
  ref?: HTMLElement | null;
  class?: string;
  overlayProps?: { class?: string };
  children?: MockSnippet;
  onOpenAutoFocus?: (event: Event) => void;
  onCloseAutoFocus?: (event: Event) => void;
  onEscapeKeydown?: (event: Event) => void;
  onInteractOutside?: (event: Event) => void;
}

const analytics = vi.hoisted(() => ({ capture: vi.fn() }));
const motion = vi.hoisted(() => ({ open: vi.fn(), close: vi.fn(), destroy: vi.fn() }));
const dialog = vi.hoisted(() => ({
  root: undefined as MockRootProps | undefined,
  content: undefined as MockContentProps | undefined,
}));

vi.mock("$lib/analytics", () => analytics);
vi.mock("./FeatureIllustration.svelte", () => ({ default: () => {} }));
vi.mock("./feature-motion", () => ({
  createFeatureMotion: () => ({ open: motion.open, close: motion.close, destroy: motion.destroy }),
}));

vi.mock("@reintersect/ui", () => {
  const renderInto = (element: HTMLElement, children: MockSnippet | undefined) => {
    const inner = document.createComment("");

    element.append(inner);
    children?.(inner);
  };
  const wrapper =
    (tag: string) => (anchor: Node, props: { class?: string; children?: MockSnippet }) => {
      const element = document.createElement(tag);

      element.className = props.class ?? "";
      renderInto(element, props.children);
      (anchor as ChildNode).before(element);
    };
  const Root = (anchor: Node, props: MockRootProps) => {
    dialog.root = props;
    props.children?.(anchor);
  };
  const Content = (_anchor: Node, props: MockContentProps) => {
    const overlay = document.createElement("div");
    const panel = document.createElement("div");

    overlay.className = props.overlayProps?.class ?? "";
    panel.className = props.class ?? "";
    document.body.append(overlay, panel);
    renderInto(panel, props.children);
    dialog.content = props;
    props.ref = panel;
  };

  return { Dialog: { Root, Content, Title: wrapper("h2"), Description: wrapper("p") } };
});

interface Deferred<T> {
  promise: Promise<T>;
  resolve: (value: T) => void;
}

const createDeferred = <T>(): Deferred<T> => {
  const handle = { resolve: undefined as ((value: T) => void) | undefined };
  const promise = new Promise<T>((resolve) => {
    handle.resolve = resolve;
  });

  return { promise, resolve: (value) => handle.resolve?.(value) };
};

const FEATURE = FEATURES.find((feature) => feature.id === "sdk");
if (!FEATURE) throw new Error("Expected the sdk feature");

const stubMatchMedia = (matches: boolean) => {
  vi.stubGlobal("matchMedia", (media: string) => ({
    matches,
    media,
    onchange: null,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
    addListener: vi.fn(),
    removeListener: vi.fn(),
    dispatchEvent: vi.fn(),
  }));
};

const renderPanel = (onClose: () => void) => {
  const source = document.createElement("button");

  source.type = "button";
  source.className = "feature-card";
  source.dataset.featureId = FEATURE.id;
  document.body.append(source);

  const selection: FeatureSelection = { feature: FEATURE, source, keyboard: false };
  const view = render(FeaturePanel, { props: { selection, onClose } });

  return { source, view };
};

const closeControl = () => {
  const control = document.querySelector<HTMLButtonElement>(".feature-panel-close");
  if (!control) throw new Error("Expected the panel close control");

  return control;
};

const cancellable = () => new Event("focus", { cancelable: true });

beforeEach(() => {
  stubMatchMedia(false);
  vi.clearAllMocks();
  dialog.root = undefined;
  dialog.content = undefined;
  motion.open.mockReturnValue(Promise.resolve(true));
  motion.close.mockReturnValue(Promise.resolve());
});

afterEach(() => {
  cleanup();
  document.body.replaceChildren();
  vi.unstubAllGlobals();
});

describe("feature panel", () => {
  it("records the opened feature once the entrance finishes", async () => {
    const entrance = createDeferred<boolean>();
    motion.open.mockReturnValue(entrance.promise);
    renderPanel(vi.fn());
    await waitFor(() => expect(motion.open).toHaveBeenCalledOnce());

    entrance.resolve(true);

    await waitFor(() =>
      expect(analytics.capture).toHaveBeenCalledExactlyOnceWith("landing_feature_opened", {
        feature_id: FEATURE.id,
        section_id: FEATURE.section,
        surface: "dialog",
      }),
    );
  });

  it("records nothing when the entrance was interrupted", async () => {
    const entrance = createDeferred<boolean>();
    motion.open.mockReturnValue(entrance.promise);
    renderPanel(vi.fn());
    await waitFor(() => expect(motion.open).toHaveBeenCalledOnce());

    entrance.resolve(false);
    await entrance.promise;
    await tick();

    expect(analytics.capture).not.toHaveBeenCalled();
  });

  it("closes once for a burst of dismissals and hands focus back to the card", async () => {
    const exit = createDeferred<void>();
    motion.close.mockReturnValue(exit.promise);
    const onClose = vi.fn();
    const { source } = renderPanel(onClose);
    await waitFor(() => expect(motion.open).toHaveBeenCalledOnce());

    const openFocus = cancellable();
    dialog.content?.onOpenAutoFocus?.(openFocus);

    expect(openFocus.defaultPrevented).toBe(true);
    expect(document.activeElement).toBe(closeControl());

    const escape = new KeyboardEvent("keydown", { key: "Escape", cancelable: true });
    const outside = new Event("pointerdown", { cancelable: true });

    dialog.content?.onEscapeKeydown?.(escape);
    dialog.content?.onInteractOutside?.(outside);
    await fireEvent.click(closeControl());

    expect(escape.defaultPrevented).toBe(true);
    expect(outside.defaultPrevented).toBe(true);
    expect(motion.close).toHaveBeenCalledOnce();
    expect(onClose).not.toHaveBeenCalled();

    exit.resolve();
    await waitFor(() => expect(onClose).toHaveBeenCalledOnce());
    await tick();

    expect(dialog.root?.open).toBe(false);

    const closeFocus = cancellable();
    dialog.content?.onCloseAutoFocus?.(closeFocus);

    expect(closeFocus.defaultPrevented).toBe(true);
    expect(document.activeElement).toBe(source);
  });

  it("cancels the motion when the panel unmounts mid-flight", async () => {
    motion.open.mockReturnValue(new Promise<boolean>(() => {}));
    motion.close.mockReturnValue(new Promise<void>(() => {}));
    const { view } = renderPanel(vi.fn());
    await waitFor(() => expect(motion.open).toHaveBeenCalledOnce());

    view.unmount();
    await tick();

    expect(motion.destroy).toHaveBeenCalledOnce();
    expect(motion.close).not.toHaveBeenCalled();
  });
});
