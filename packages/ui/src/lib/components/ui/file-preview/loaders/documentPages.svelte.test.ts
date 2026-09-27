import { Effect } from "effect";
import { afterEach, describe, expect, it, vi } from "vitest";
import { FilePreviewFetchError } from "#lib/components/ui/file-preview/errors.js";
import { DocumentPages } from "./documentPages.svelte.ts";

const mocks = vi.hoisted(() => ({
  loadBytes: vi.fn(),
  loadServerPage: vi.fn(),
  renderPdfPage: vi.fn(),
}));

vi.mock("./byteCache.ts", async () => {
  const { Effect: MockEffect } = await import("effect");
  return {
    loadBytes: mocks.loadBytes,
    retainArtifact: <A, E>({ acquire }: { acquire: Effect.Effect<A, E> }) =>
      acquire.pipe(MockEffect.map((artifact) => ({ artifact, release: () => undefined }))),
  };
});

vi.mock("./pdf.ts", async () => {
  const { Effect: MockEffect } = await import("effect");
  return {
    loadPdfDocument: () => MockEffect.succeed({ numPages: 3 }),
    destroyPdfDocument: () => undefined,
    pdfPageSize: () => MockEffect.succeed({ width: 612, height: 792 }),
  };
});

vi.mock("./pdfRaster.ts", () => ({ renderPdfPage: mocks.renderPdfPage }));

vi.mock("./serverPage.ts", () => ({ loadServerPage: mocks.loadServerPage }));

const META = { fileId: "file-1", fileName: "Report.pdf", kind: "pdf" as const };

const createPages = (pageCount?: number) =>
  new DocumentPages({
    urls: { inline: `https://api.test/${crypto.randomUUID()}`, content: "direct" },
    fileName: "Report.pdf",
    pageCount,
  });

mocks.loadBytes.mockImplementation(() =>
  Effect.succeed({ bytes: new Uint8Array([1]), truncated: false }),
);
mocks.renderPdfPage.mockImplementation(({ page }: { page: number }) =>
  Effect.sleep("5 millis").pipe(Effect.as({ src: `blob:page-${page}`, width: 1224, height: 1584 })),
);

mocks.loadServerPage.mockImplementation((src: string) =>
  Effect.succeed({ src, width: 1086, height: 1536 }),
);

const pageImage = ({ page, width, format }: { page: number; width: number; format: string }) =>
  `https://api.test/asset/image/file-1?w=${width}&f=${format}&p=${page}`;

const createServerPages = (renderedPageCount: number, content: "api" | "direct" = "api") =>
  new DocumentPages({
    urls: { inline: `https://api.test/${crypto.randomUUID()}`, content, pageImage },
    fileName: "Report.pdf",
    pageCount: 3,
    renderedPageCount,
  });

afterEach(() => {
  mocks.loadBytes.mockClear();
  mocks.loadServerPage.mockClear();
  mocks.renderPdfPage.mockClear();
});

describe("DocumentPages", () => {
  it("always emits the first page before the page count is known", () => {
    const [first, ...rest] = createPages().items(META);

    expect(rest).toHaveLength(0);
    expect(first?.height ?? 0).toBeCloseTo(((first?.width ?? 0) * 1300) / 1000);
    expect(first).toMatchObject({
      src: "",
      alt: "Report.pdf, page 1",
      revision: "0:p",
      document: { fileId: "file-1", page: 0, pageCount: 1 },
    });
  });

  it("updates the page and its revision once rendered", async () => {
    const pages = createPages(3);

    expect(pages.items(META).map((item) => item.revision)).toEqual(["0:p", "1:p", "2:p"]);

    await Effect.runPromise(pages.render(1));
    const items = pages.items(META);

    expect(items.map((item) => item.revision)).toEqual(["0:p", "1:r", "2:p"]);
    expect(items[1]).toMatchObject({ src: "blob:page-2", width: 1224, height: 1584 });
    expect(items[0]?.height ?? 0).toBeCloseTo(((items[0]?.width ?? 0) * 792) / 612);
    expect(pages.pageCount).toBe(3);
  });

  it("renders a page once when asked twice", async () => {
    const pages = createPages(2);
    const [first] = pages.items(META);

    await Effect.runPromise(
      Effect.all([first?.render?.() ?? Effect.void, pages.render(0)], { concurrency: 2 }),
    );
    await Effect.runPromise(pages.render(0));

    expect(mocks.renderPdfPage).toHaveBeenCalledOnce();
    expect(pages.pages.get(0)?.src).toBe("blob:page-1");
  });

  it("shows the card snapshot for the first page at render width until the PDF loads", async () => {
    const pages = createPages(2);
    pages.usePlaceholder({ src: "blob:snapshot", width: 300, height: 400 });

    const [first, second] = pages.items(META);
    expect(first).toMatchObject({ placeholderSrc: "blob:snapshot" });
    expect(second?.placeholderSrc).toBeUndefined();
    expect(first?.width).toBeGreaterThan(300);
    expect((first?.height ?? 0) / (first?.width ?? 1)).toBeCloseTo(4 / 3);
    expect([second?.width, second?.height]).toEqual([first?.width, first?.height]);

    await Effect.runPromise(pages.render(1));
    const [afterLoad] = pages.items(META);
    expect(afterLoad).toMatchObject({
      src: "",
      placeholderSrc: "blob:snapshot",
      width: first?.width,
    });
    expect(afterLoad?.height ?? 0).toBeCloseTo(((first?.width ?? 0) * 792) / 612);
  });

  it("ignores a snapshot without a usable size", () => {
    const pages = createPages(1);
    pages.usePlaceholder({ src: "blob:snapshot", width: 0, height: 0 });

    const [first] = pages.items(META);
    expect(first?.placeholderSrc).toBeUndefined();
    expect(first?.height ?? 0).toBeCloseTo(((first?.width ?? 0) * 1300) / 1000);
  });

  it("revokes rendered pages on dispose", async () => {
    const revoke = vi.spyOn(URL, "revokeObjectURL").mockImplementation(() => undefined);
    const pages = createPages(1);

    await Effect.runPromise(pages.render(0));
    pages.dispose();

    expect(revoke).toHaveBeenCalledWith("blob:page-1");
    expect(pages.items(META)[0]?.src).toBe("");
    revoke.mockRestore();
  });

  describe("server-rendered pages", () => {
    it("uses the server thumbnail for a rendered page without loading the PDF", () => {
      const pages = createServerPages(2);

      pages.requestThumbnail(1);

      expect(pages.pages.get(1)?.thumbnailSrc).toBe(
        pageImage({ page: 1, width: 320, format: "webp" }),
      );
      expect(mocks.loadBytes).not.toHaveBeenCalled();
      expect(mocks.renderPdfPage).not.toHaveBeenCalled();
    });

    it("renders a rendered page from the server jpeg", async () => {
      const pages = createServerPages(2);

      await Effect.runPromise(pages.render(1));

      const src = pageImage({ page: 1, width: 1536, format: "jpeg" });
      expect(mocks.loadServerPage).toHaveBeenCalledWith(src);
      expect(pages.pages.get(1)).toMatchObject({ src, width: 1086, height: 1536 });
      expect(mocks.renderPdfPage).not.toHaveBeenCalled();
    });

    it("renders pages past the rendered count with pdf.js", async () => {
      const pages = createServerPages(2);

      await Effect.runPromise(pages.render(2));
      pages.requestThumbnail(2);

      expect(mocks.loadServerPage).not.toHaveBeenCalled();
      expect(mocks.renderPdfPage).toHaveBeenCalledWith(expect.objectContaining({ page: 3 }));
      expect(pages.pages.get(2)?.src).toBe("blob:page-3");
    });

    it("keeps direct blob documents on pdf.js", async () => {
      const pages = createServerPages(3, "direct");

      await Effect.runPromise(pages.render(0));

      expect(mocks.loadServerPage).not.toHaveBeenCalled();
      expect(pages.pages.get(0)?.src).toBe("blob:page-1");
    });

    it("falls back to pdf.js when the server page cannot load", async () => {
      mocks.loadServerPage.mockReturnValueOnce(
        Effect.fail(new FilePreviewFetchError({ stage: "object" })),
      );
      const pages = createServerPages(2);

      await Effect.runPromise(pages.render(0));

      expect(mocks.loadServerPage).toHaveBeenCalledOnce();
      expect(pages.pages.get(0)?.src).toBe("blob:page-1");
    });
  });
});
