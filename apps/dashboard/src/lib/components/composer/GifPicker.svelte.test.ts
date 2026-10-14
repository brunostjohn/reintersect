import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/svelte";
import { Effect } from "effect";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { registerGifShare, searchGifs } from "$lib/gifs/klipy";
import { GifUnavailable } from "$lib/gifs/types";
import Host from "./GifPicker.test.svelte";

vi.mock("$lib/gifs/config", () => ({ KLIPY_API_KEY: "test" }));
vi.mock("$lib/gifs/klipy", () => ({
  searchGifs: vi.fn(),
  registerGifShare: vi.fn(() => Effect.void),
}));

const gif = {
  id: 1,
  slug: "wave",
  title: "Wave",
  type: "gif" as const,
  file: {
    hd: { gif: { url: "https://static.klipy.com/wave.gif", width: 200, height: 150 } },
    sm: { gif: { url: "https://static.klipy.com/wave.gif", width: 200, height: 150 } },
  },
};

class TestResizeObserver implements ResizeObserver {
  constructor(private readonly callback: ResizeObserverCallback) {}

  observe(target: Element) {
    Object.defineProperty(target, "offsetParent", { configurable: true, value: document.body });
    const height = target.hasAttribute("data-scroll-area-viewport") ? 262 : 120;
    Object.defineProperty(target, "clientHeight", { configurable: true, value: height });
    const size: ResizeObserverSize[] = [{ blockSize: height, inlineSize: 320 }];
    const entry: ResizeObserverEntry = {
      target,
      contentRect: new DOMRectReadOnly(0, 0, 320, height),
      borderBoxSize: size,
      contentBoxSize: size,
      devicePixelContentBoxSize: size,
    };
    this.callback([entry], this);
  }

  unobserve() {}

  disconnect() {}
}

beforeEach(() => {
  vi.stubGlobal("ResizeObserver", TestResizeObserver);
  vi.stubGlobal("requestAnimationFrame", (callback: FrameRequestCallback) =>
    window.setTimeout(() => callback(performance.now()), 0),
  );
  vi.stubGlobal("cancelAnimationFrame", (frame: number) => window.clearTimeout(frame));
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

it("automatically fills a short first page in provider order", async () => {
  vi.mocked(searchGifs).mockImplementation(({ page }) =>
    Effect.succeed({
      data: [{ ...gif, id: page, title: `Wave ${page}` }],
      current_page: page,
      has_next: page === 1,
    }),
  );
  const pick = vi.fn(() => true);
  render(Host, { onPick: pick });
  await screen.findByRole("button", { name: "Insert Wave 2" });
  expect(screen.getByRole("button", { name: "Insert Wave 1" })).toBeTruthy();
  expect(searchGifs).toHaveBeenCalledTimes(2);
  expect(
    screen
      .getAllByRole("button", { name: /^Insert Wave/u })
      .map((button) => button.getAttribute("aria-label")),
  ).toStrictEqual(["Insert Wave 1", "Insert Wave 2"]);

  await fireEvent.click(screen.getByRole("button", { name: "Insert Wave 2" }));
  expect(pick).toHaveBeenCalledOnce();
  expect(registerGifShare).toHaveBeenCalledExactlyOnceWith({
    apiKey: "test",
    slug: "wave",
    query: "",
  });
});

it.each([1, 2])("stops pagination when page %i is empty despite has_next", async (emptyPage) => {
  vi.mocked(searchGifs).mockImplementation(({ page }) =>
    Effect.succeed({
      data: page < emptyPage ? [gif] : [],
      current_page: page,
      has_next: true,
    }),
  );
  render(Host, { onPick: () => true });
  await waitFor(() => expect(searchGifs).toHaveBeenCalledTimes(emptyPage));
  await waitFor(() => expect(document.querySelector('[aria-busy="true"]')).toBeNull());
  await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
  await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
  expect(searchGifs).toHaveBeenCalledTimes(emptyPage);
});

it("stops paging when nothing bounds the list height", async () => {
  vi.spyOn(HTMLElement.prototype, "offsetHeight", "get").mockReturnValue(262);
  vi.spyOn(Element.prototype, "scrollHeight", "get").mockReturnValue(262);
  vi.mocked(searchGifs).mockImplementation(({ page }) =>
    Effect.succeed({
      data: [{ ...gif, id: page, title: `Wave ${page}` }],
      current_page: page,
      has_next: page < 6,
    }),
  );
  render(Host, { onPick: () => true });
  await screen.findByRole("button", { name: "Insert Wave 1" });
  await new Promise<void>((resolve) => setTimeout(resolve, 100));
  expect(vi.mocked(searchGifs).mock.calls.length).toBeLessThanOrEqual(2);
});

it("keeps a large result set virtualized and crops GIFs into the fixed tiles", async () => {
  const results = Array.from({ length: 120 }, (_, index) => ({
    ...gif,
    id: index + 1,
    title: `Wave ${index + 1}`,
  }));
  vi.mocked(searchGifs).mockReturnValue(
    Effect.succeed({ data: results, current_page: 1, has_next: false }),
  );

  const { container } = render(Host, { onPick: () => true });
  await screen.findByRole("button", { name: "Insert Wave 1" });

  const buttons = container.querySelectorAll('button[aria-label^="Insert "]');
  expect(buttons.length).toBeGreaterThan(0);
  expect(buttons.length).toBeLessThan(results.length);
  expect(buttons[0]?.className).toContain("aspect-[4/3]");
  expect(buttons[0]?.querySelector("img")?.className).toContain("object-cover");
});

it("keeps retry available and pauses automatic paging after a next-page failure", async () => {
  vi.mocked(searchGifs).mockImplementation(({ page }) =>
    page === 1
      ? Effect.succeed({ data: [gif], current_page: 1, has_next: true })
      : Effect.fail(new GifUnavailable()),
  );
  const { container } = render(Host, { onPick: () => true });

  await screen.findByRole("button", { name: "Try again" });
  expect(searchGifs).toHaveBeenCalledTimes(2);
  const viewport = container.querySelector("[data-scroll-area-viewport]");
  expect(viewport).not.toBeNull();
  if (viewport) {
    await fireEvent.scroll(viewport);
    await fireEvent.scroll(viewport);
  }
  expect(searchGifs).toHaveBeenCalledTimes(2);

  vi.mocked(searchGifs).mockImplementation(({ page }) =>
    Effect.succeed({
      data: [{ ...gif, id: page, title: `Wave ${page}` }],
      current_page: page,
      has_next: false,
    }),
  );
  await fireEvent.click(screen.getByRole("button", { name: "Try again" }));
  await screen.findByRole("button", { name: "Insert Wave 2" });
  expect(searchGifs).toHaveBeenCalledTimes(3);
});

it("hides stale results immediately and recovers from a failed search", async () => {
  vi.mocked(searchGifs).mockImplementation(({ query }) =>
    query
      ? Effect.fail(new GifUnavailable())
      : Effect.succeed({ data: [gif], current_page: 1, has_next: false }),
  );
  render(Host, { onPick: () => false });
  await screen.findByRole("button", { name: "Insert Wave" });
  await fireEvent.input(screen.getByPlaceholderText("Search KLIPY"), { target: { value: "cat" } });
  expect(screen.queryByRole("button", { name: "Insert Wave" })).toBeNull();
  await screen.findByRole("button", { name: "Try again" });
  vi.mocked(searchGifs).mockReturnValue(
    Effect.succeed({ data: [gif], current_page: 1, has_next: false }),
  );
  await fireEvent.click(screen.getByRole("button", { name: "Try again" }));
  await fireEvent.click(await screen.findByRole("button", { name: "Insert Wave" }));
  expect(registerGifShare).not.toHaveBeenCalled();
});

it("interrupts an in-flight request when the picker unmounts", async () => {
  const interrupted = vi.fn();
  vi.mocked(searchGifs).mockReturnValue(
    Effect.never.pipe(Effect.onInterrupt(() => Effect.sync(interrupted))),
  );
  const view = render(Host, { onPick: () => true });
  await waitFor(() => expect(searchGifs).toHaveBeenCalledOnce());
  await view.unmount();
  await waitFor(() => expect(interrupted).toHaveBeenCalledOnce());
});

it("only requests GIFs while the GIF tab is active", async () => {
  const interrupted = vi.fn();
  vi.mocked(searchGifs).mockReturnValue(
    Effect.never.pipe(Effect.onInterrupt(() => Effect.sync(interrupted))),
  );
  render(Host, { onPick: () => true, mediaPicker: true });
  expect(screen.getByRole("tab", { name: "Emoji" }).getAttribute("aria-selected")).toBe("true");
  expect(searchGifs).not.toHaveBeenCalled();

  await fireEvent.click(screen.getByRole("tab", { name: "GIFs" }));
  await waitFor(() => expect(searchGifs).toHaveBeenCalledOnce());
  await fireEvent.click(screen.getByRole("tab", { name: "Emoji" }));
  await waitFor(() => expect(interrupted).toHaveBeenCalledOnce());
  expect(screen.queryByPlaceholderText("Search KLIPY")).toBeNull();
});

it("drops the tab bar when emoji is the only tab", () => {
  render(Host, { onPick: () => true, mediaPicker: true, gifs: false });
  expect(screen.queryByRole("tablist")).toBeNull();
  expect(screen.queryByRole("tab")).toBeNull();
  expect(screen.queryByRole("tabpanel")).toBeNull();
  expect(screen.getByPlaceholderText("Search for an emoji...")).toBeTruthy();
  expect(searchGifs).not.toHaveBeenCalled();
});

it("clears emoji search and jumps to a category", async () => {
  vi.spyOn(HTMLElement.prototype, "animate").mockReturnValue({
    cancel: vi.fn(),
    onfinish: null,
  } as unknown as Animation);
  const { container } = render(Host, { onPick: () => true, mediaPicker: true });
  const viewport = container.querySelector<HTMLDivElement>(".overflow-y-auto");
  if (!viewport) throw new Error("Missing emoji viewport");

  viewport.scrollTo = (options) => {
    viewport.scrollTop = typeof options === "number" ? options : (options?.top ?? 0);
    viewport.dispatchEvent(new Event("scroll"));
  };
  const search = screen.getByPlaceholderText<HTMLInputElement>("Search for an emoji...");
  await fireEvent.input(search, { target: { value: "cat" } });
  await screen.findAllByText("Search Results");

  const category = screen.getByRole("button", { name: "Food & Drink" });
  await fireEvent.click(category);
  expect(search.value).toBe("");
  await waitFor(() => expect(viewport.scrollTop).toBeGreaterThan(0));
  await fireEvent.scroll(viewport);
  await waitFor(() => expect(category.getAttribute("aria-current")).toBe("true"));
  expect(screen.queryAllByText("Search Results")).toHaveLength(0);
});
