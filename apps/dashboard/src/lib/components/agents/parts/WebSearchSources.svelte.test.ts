import type { WebSearchSource } from "./webSearchSources";
import { cleanup, fireEvent, render, screen } from "@testing-library/svelte";
import { afterEach, describe, expect, it, vi } from "vitest";
import { readyWebDetails } from "./referenceChipStoryFixtures";
import Harness from "./WebSearchSourcesHarness.test.svelte";

const capture = vi.hoisted(() => vi.fn());

vi.mock("$lib/analytics", () => ({ analytics: { capture } }));
vi.mock("$lib/components/editor/adapters/integrationEditorData", () => ({
  provideZeroIntegrationEditorData: () => undefined,
}));

const source = (hostname: string, title?: string): WebSearchSource => ({
  hostname,
  url: `https://${hostname}/page`,
  title,
});

afterEach(() => {
  cleanup();
  capture.mockReset();
});

describe("WebSearchSources", () => {
  it("renders each source as a compact web reference chip that opens in a new tab", () => {
    render(Harness, { sources: [source("www.x.com", "Hayden Bleasel")] });

    const link = screen.getByRole("link", { name: /Hayden Bleasel/ });

    expect(link.getAttribute("href")).toBe("https://www.x.com/page");
    expect(link.getAttribute("target")).toBe("_blank");
    expect(link.getAttribute("rel")).toBe("noopener noreferrer");
    expect(link.getAttribute("data-type")).toBe("externalReference");
    expect(link.getAttribute("data-provider")).toBe("web");
    expect(link.textContent?.trim()).toBe("Hayden Bleasel");
  });

  it("falls back to the hostname when a source carries no title", () => {
    render(Harness, { sources: [source("vercel.com")] });

    expect(screen.getByRole("link", { name: /vercel\.com/ }).textContent?.trim()).toBe(
      "vercel.com",
    );
  });

  it("never loads a favicon from a third party", () => {
    render(Harness, { sources: [source("www.x.com"), source("vercel.com")] });

    expect(document.querySelector('img[src*="google.com"]')).toBeNull();
  });

  it("truncates past the limit and counts the rest", () => {
    render(Harness, {
      sources: ["a.com", "b.com", "c.com", "d.com", "e.com"].map((host) => source(host)),
    });

    expect(screen.getAllByRole("link")).toHaveLength(3);
    expect(screen.queryByText("+2")).not.toBeNull();
    expect(screen.queryByRole("link", { name: /d\.com/ })).toBeNull();
  });

  it("shows no overflow chip when everything fits", () => {
    render(Harness, { sources: [source("a.com"), source("b.com")] });

    expect(screen.getAllByRole("link")).toHaveLength(2);
    expect(screen.queryByText(/^\+/)).toBeNull();
  });

  it("renders an empty strip for an empty source list", () => {
    render(Harness, { sources: [] });

    expect(screen.queryAllByRole("link")).toHaveLength(0);
    expect(document.querySelector("[data-web-search-sources]")?.textContent?.trim()).toBe("");
  });

  it("records a web search preview once the stored page opens in the hover card", async () => {
    const page = source("vercel.com", "AI SDK 6");

    render(Harness, {
      sources: [page],
      resolve: () => Promise.resolve(readyWebDetails(page)),
    });

    const link = screen.getByRole("link", { name: /AI SDK 6/ });

    await vi.waitFor(() => expect(link.getAttribute("aria-busy")).toBeNull());
    await fireEvent.focus(link);

    await vi.waitFor(() =>
      expect(capture).toHaveBeenCalledWith("reference_preview_opened", {
        provider: "web",
        opened_from: "web_search",
      }),
    );
    expect(capture).toHaveBeenCalledTimes(1);
  });
});
