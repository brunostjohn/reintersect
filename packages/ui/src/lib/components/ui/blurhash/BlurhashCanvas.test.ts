import { cleanup, render, waitFor } from "@testing-library/svelte";
import { afterEach, describe, expect, it, vi } from "vitest";
import BlurhashCanvas from "./BlurhashCanvas.svelte";

const { captureException } = vi.hoisted(() => ({
  captureException: vi.fn(),
}));

vi.mock("@sentry/svelte", () => ({ captureException }));

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  captureException.mockReset();
});

describe("BlurhashCanvas", () => {
  it("uses the same integer dimensions for decoding and the canvas", async () => {
    const createImageData = vi.fn((width: number, height: number) => ({
      data: new Uint8ClampedArray(width * height * 4),
    }));
    const putImageData = vi.fn();

    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue({
      createImageData,
      putImageData,
    } as unknown as CanvasRenderingContext2D);

    const { container } = render(BlurhashCanvas, {
      hash: "LEHV6nWB2yk8pyo0adR*.7kCMdnj",
      show: true,
      width: 600,
      height: 337.5,
    });

    await waitFor(() => expect(putImageData).toHaveBeenCalledOnce());

    const canvas = container.querySelector("canvas");
    expect(canvas?.width).toBe(64);
    expect(canvas?.height).toBe(36);
    expect(createImageData).toHaveBeenCalledWith(64, 36);
    expect(captureException).not.toHaveBeenCalled();
  });
});
