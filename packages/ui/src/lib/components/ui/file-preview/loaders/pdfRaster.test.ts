import type { RenderPdfPageOptions } from "./pdfRaster.ts";
import { Effect } from "effect";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { renderPdfPage } from "./pdfRaster.ts";

class FakeOffscreenCanvas {
  constructor(
    readonly width: number,
    readonly height: number,
  ) {}

  convertToBlob({ type }: { type: string }) {
    return Promise.resolve(new Blob(["page"], { type }));
  }
}

const concurrency = { active: 0, peak: 0, cleanups: 0 };

const fakePage = {
  getViewport: ({ scale }: { scale: number }) => ({ width: 600 * scale, height: 800 * scale }),
  render: () => {
    concurrency.active += 1;
    concurrency.peak = Math.max(concurrency.peak, concurrency.active);

    return {
      promise: Effect.runPromise(
        Effect.sleep("5 millis").pipe(
          Effect.andThen(() => {
            concurrency.active -= 1;
          }),
        ),
      ),
      cancel: () => undefined,
    };
  },
  cleanup: () => {
    concurrency.cleanups += 1;
    return true;
  },
};

const fakePdf = {
  getPage: () => Promise.resolve(fakePage),
} as unknown as RenderPdfPageOptions["pdf"];

beforeEach(() => {
  Object.assign(concurrency, { active: 0, peak: 0, cleanups: 0 });
  vi.stubGlobal("OffscreenCanvas", FakeOffscreenCanvas);
  vi.spyOn(URL, "createObjectURL").mockImplementation(() => `blob:page-${crypto.randomUUID()}`);
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("renderPdfPage", () => {
  it("renders at the target width and cleans the page up", async () => {
    const page = await Effect.runPromise(
      renderPdfPage({ pdf: fakePdf, page: 1, targetWidth: 300 }),
    );

    expect(page).toEqual({ src: expect.stringMatching(/^blob:page-/), width: 300, height: 400 });
    expect(concurrency.cleanups).toBe(1);
  });

  it("renders at most two pages at a time", async () => {
    const pages = await Effect.runPromise(
      Effect.forEach(
        [1, 2, 3, 4, 5, 6],
        (page) => renderPdfPage({ pdf: fakePdf, page, targetWidth: 160 }),
        { concurrency: "unbounded" },
      ),
    );

    expect(pages).toHaveLength(6);
    expect(concurrency.peak).toBe(2);
    expect(concurrency.cleanups).toBe(6);
  });
});
