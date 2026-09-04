import type { WebSearchSource } from "./webSearchSources";
import { cleanup, render, screen } from "@testing-library/svelte";
import { afterEach, describe, expect, it } from "vitest";
import WebSearchSources from "./WebSearchSources.svelte";

const source = (hostname: string, title?: string): WebSearchSource => ({
  hostname,
  url: `https://${hostname}/page`,
  title,
});

afterEach(cleanup);

describe("WebSearchSources", () => {
  it("links each pill to its source and labels it with the citation title", () => {
    render(WebSearchSources, { sources: [source("www.x.com", "Hayden Bleasel")] });

    const link = screen.getByRole("link", { name: "www.x.com" });

    expect(link.getAttribute("href")).toBe("https://www.x.com/page");
    expect(link.getAttribute("target")).toBe("_blank");
    expect(link.getAttribute("rel")).toBe("noopener noreferrer");
    expect(link.getAttribute("title")).toBe("Hayden Bleasel");
  });

  it("falls back to the url when a citation carries no title", () => {
    render(WebSearchSources, { sources: [source("vercel.com")] });

    expect(screen.getByRole("link", { name: "vercel.com" }).getAttribute("title")).toBe(
      "https://vercel.com/page",
    );
  });

  it("loads each favicon from google and drops the ones google cannot serve", async () => {
    render(WebSearchSources, { sources: [source("www.x.com"), source("vercel.com")] });

    const favicons = screen.getAllByRole("presentation");

    expect(favicons).toHaveLength(2);
    expect(favicons[0]?.getAttribute("src")).toBe(
      "https://www.google.com/s2/favicons?domain=www.x.com&sz=64",
    );

    favicons[0]?.dispatchEvent(new Event("error"));
    await Promise.resolve();

    expect(screen.getAllByRole("presentation")).toHaveLength(1);
    expect(screen.queryByRole("link", { name: "www.x.com" })).not.toBeNull();
  });

  it("truncates past the limit and counts the rest", () => {
    render(WebSearchSources, {
      sources: ["a.com", "b.com", "c.com", "d.com", "e.com"].map((host) => source(host)),
    });

    expect(screen.getAllByRole("link")).toHaveLength(3);
    expect(screen.queryByText("+2")).not.toBeNull();
    expect(screen.queryByRole("link", { name: "d.com" })).toBeNull();
  });

  it("shows no overflow chip when everything fits", () => {
    render(WebSearchSources, { sources: [source("a.com"), source("b.com")] });

    expect(screen.getAllByRole("link")).toHaveLength(2);
    expect(screen.queryByText(/^\+/)).toBeNull();
  });
});
