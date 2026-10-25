import type { DitherController, DitherFind } from "$lib/components/homepage/dither/types";
import { cleanup, render } from "@testing-library/svelte";
import { afterEach, describe, expect, it, vi } from "vitest";

interface FieldHooks {
  onReady: () => void;
  onFallback: () => void;
}

const created: Array<{ options: FieldHooks; controller: DitherController }> = [];

vi.mock("./dither", () => ({
  createDitherField: vi.fn((options: FieldHooks) => {
    const controller = {
      setLit: vi.fn<(lit: boolean) => void>(),
      setSuspended: vi.fn<(suspended: boolean) => void>(),
      setOrder: vi.fn<(order: number) => void>(),
      setFind: vi.fn<(find: DitherFind | null) => void>(),
      destroy: vi.fn<() => void>(),
    };
    created.push({ options, controller });
    return controller;
  }),
}));

afterEach(() => {
  cleanup();
  created.length = 0;
});

interface MountProps {
  preset: "hero" | "waiting" | "knows";
  lit?: boolean;
  order?: number;
  find?: DitherFind | null;
  standin?: boolean;
}

const mount = async (props: MountProps) => {
  const { default: DitherField } = await import("./DitherField.svelte");
  const view = render(DitherField, { props });
  const field = view.container.querySelector(".dither-field");
  if (!(field instanceof HTMLElement)) throw new Error("Expected a dither field");

  return { view, field };
};

describe("DitherField", () => {
  it("server-renders a dithered stand-in with the preset's inks", async () => {
    const { field } = await mount({ preset: "hero" });

    expect(field.getAttribute("aria-hidden")).toBe("true");
    expect(field.querySelectorAll(".dither-field-layer")).toHaveLength(15);
    expect(field.querySelectorAll('.dither-field-layer[data-ink="bright"]')).toHaveLength(3);
    expect(field.querySelector("canvas.dither-field-canvas")).not.toBeNull();
    expect(field.style.getPropertyValue("--dither-ink-deep")).toBe("rgb(140 101 240 / 0.62)");
    expect(field.style.getPropertyValue("--dither-idle")).toBe("1");
    const first = field.querySelector('.dither-field-layer[data-level="1"][data-ink="deep"]');
    expect(first instanceof HTMLElement && first.style.getPropertyValue("--dither-ring")).toBe(
      "80.07%",
    );
  });

  it("keeps scene stand-ins dim until lit", async () => {
    const { view, field } = await mount({ preset: "waiting", lit: false });

    expect(field.style.getPropertyValue("--dither-idle")).toBe("0.22");
    expect(field.classList.contains("dither-lit")).toBe(false);
    await view.rerender({ preset: "waiting", lit: true });
    expect(field.classList.contains("dither-lit")).toBe(true);
    expect(created[0]?.controller.setLit).toHaveBeenLastCalledWith(true);
  });

  it("crossfades to the canvas on ready and back to the stand-in on fallback", async () => {
    const { field } = await mount({ preset: "hero" });
    const hooks = created[0]?.options;
    if (!hooks) throw new Error("Expected the field controller to be created");

    expect(field.classList.contains("dither-ready")).toBe(false);
    hooks.onReady();
    await vi.waitFor(() => {
      expect(field.classList.contains("dither-ready")).toBe(true);
    });
    hooks.onFallback();
    await vi.waitFor(() => {
      expect(field.classList.contains("dither-ready")).toBe(false);
      expect(field.classList.contains("dither-fallback")).toBe(true);
    });
  });

  it("starts ordered with no find patch by default", async () => {
    await mount({ preset: "hero" });
    const controller = created[0]?.controller;

    expect(controller?.setOrder).toHaveBeenLastCalledWith(1);
    expect(controller?.setFind).toHaveBeenLastCalledWith(null);
  });

  it("forwards order and the find patch to the controller", async () => {
    const { view } = await mount({ preset: "knows", order: 0 });
    const controller = created[0]?.controller;

    expect(controller?.setOrder).toHaveBeenLastCalledWith(0);
    await view.rerender({ preset: "knows", order: 0.4, find: { x: 0.3, strength: 1 } });
    expect(controller?.setOrder).toHaveBeenLastCalledWith(0.4);
    expect(controller?.setFind).toHaveBeenLastCalledWith({ x: 0.3, strength: 1 });
    expect(created).toHaveLength(1);
  });

  it("keeps the ordered stand-in whatever the order", async () => {
    const { field } = await mount({ preset: "knows", order: 0 });

    expect(field.querySelectorAll(".dither-field-layer")).toHaveLength(15);
    expect(field.style.getPropertyValue("--dither-ink-deep")).toBe("rgb(140 101 240 / 0.62)");
  });

  it("holds the stand-in without starting the field when asked to", async () => {
    const { field } = await mount({ preset: "hero", standin: true });

    expect(created).toHaveLength(0);
    await vi.waitFor(() => {
      expect(field.classList.contains("dither-fallback")).toBe(true);
    });
  });

  it("destroys the controller on unmount", async () => {
    const { view } = await mount({ preset: "hero" });

    view.unmount();
    expect(created[0]?.controller.destroy).toHaveBeenCalledOnce();
  });
});
