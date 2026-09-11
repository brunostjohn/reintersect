import type {
  DitherImageController,
  DitherImageSource,
} from "$lib/components/homepage/dither/types";
import { cleanup, render, waitFor } from "@testing-library/svelte";
import { afterEach, describe, expect, it, vi } from "vitest";

interface FieldOptions {
  stage: HTMLElement;
  canvas: HTMLCanvasElement;
  preset: { cell: number };
  source: { kind: string };
  motion: string;
  onReady: () => void;
  onFallback: () => void;
}

const created: Array<{ options: FieldOptions; controller: DitherImageController }> = [];

const PORTRAIT_SOURCE: DitherImageSource = {
  kind: "picture",
  sizes: "300px",
  picture: {
    sources: { avif: "/portrait.avif 640w" },
    img: { src: "/portrait.jpg", w: 640, h: 640 },
  },
};

vi.mock("$lib/components/homepage/dither/image-field", () => ({
  createDitherImageField: vi.fn((options: FieldOptions) => {
    const controller = {
      setSuspended: vi.fn<(suspended: boolean) => void>(),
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

const mount = async (props: {
  preset: "portrait";
  source: DitherImageSource;
  motion: "light" | "static";
  suspended?: boolean;
  onReady?: () => void;
}) => {
  const { default: DitherImage } = await import("./DitherImage.svelte");
  const view = render(DitherImage, { props });
  const field = view.container.querySelector(".dither-image");
  if (!(field instanceof HTMLElement)) throw new Error("Expected a dither image");

  return { view, field };
};

describe("DitherImage", () => {
  it("renders a hidden canvas stage and mounts the field with its preset", async () => {
    const { field } = await mount({
      preset: "portrait",
      source: { kind: "flat" },
      motion: "light",
    });
    const [instance] = created;

    expect(field.getAttribute("aria-hidden")).toBe("true");
    expect(field.querySelector("canvas.dither-image-canvas")).not.toBeNull();
    expect(field.classList.contains("dither-ready")).toBe(false);
    expect(instance?.options.stage).toBe(field);
    expect(instance?.options.preset.cell).toBe(2);
    expect(instance?.options.source).toEqual({ kind: "flat" });
    expect(instance?.options.motion).toBe("light");
  });

  it("reports readiness through its class and the onReady callback", async () => {
    const onReady = vi.fn();
    const { field } = await mount({
      preset: "portrait",
      source: { kind: "flat" },
      motion: "static",
      onReady,
    });
    const [instance] = created;

    instance?.options.onReady();
    await waitFor(() => {
      expect(field.classList.contains("dither-ready")).toBe(true);
    });
    expect(onReady).toHaveBeenCalledOnce();
  });

  it("marks the fallback state", async () => {
    const { field } = await mount({
      preset: "portrait",
      source: PORTRAIT_SOURCE,
      motion: "light",
    });
    const [instance] = created;

    instance?.options.onFallback();
    await waitFor(() => {
      expect(field.classList.contains("dither-fallback")).toBe(true);
    });
  });

  it("forwards suspension and destroys the field on unmount", async () => {
    const { view } = await mount({ preset: "portrait", source: { kind: "flat" }, motion: "light" });
    const [instance] = created;

    await waitFor(() => {
      expect(instance?.controller.setSuspended).toHaveBeenLastCalledWith(false);
    });

    await view.rerender({
      preset: "portrait",
      source: { kind: "flat" },
      motion: "light",
      suspended: true,
    });
    expect(instance?.controller.setSuspended).toHaveBeenLastCalledWith(true);

    view.unmount();
    expect(instance?.controller.destroy).toHaveBeenCalledOnce();
  });
});
