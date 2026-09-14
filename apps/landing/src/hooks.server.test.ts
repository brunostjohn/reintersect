import type { Handle } from "@sveltejs/kit";
import { describe, expect, it, vi } from "vitest";
import { SITE_URL } from "$lib/seo";
import { handle } from "./hooks.server";

type HandleInput = Parameters<Handle>[0];

const MARKDOWN_ACCEPT = "text/markdown, text/html, */*";
const BROWSER_ACCEPT =
  "text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,*/*;q=0.8";

interface RequestOptions {
  pathname: string;
  accept?: string;
}

const createInput = ({ pathname, accept }: RequestOptions) => {
  const url = new URL(`${SITE_URL}${pathname}`);
  const request = new Request(url, { headers: accept ? { accept } : {} });
  const resolved = new Response("<!doctype html>", {
    headers: { "content-type": "text/html" },
  });
  const resolve = vi.fn(() => resolved);

  return {
    input: { event: { url, request }, resolve } as unknown as HandleInput,
    resolve,
    resolved,
  };
};

describe("request passthrough", () => {
  it.each(["/about", "/manifesto"])("passes %s to SvelteKit", async (pathname) => {
    const { input, resolve, resolved } = createInput({ pathname });

    expect(await handle(input)).toBe(resolved);
    expect(resolve).toHaveBeenCalledTimes(1);
  });
});

describe("homepage rendering", () => {
  it("renders the page for a browser", async () => {
    const { input, resolve, resolved } = createInput({ pathname: "/", accept: BROWSER_ACCEPT });

    expect(await handle(input)).toBe(resolved);
    expect(resolve).toHaveBeenCalledTimes(1);
  });

  it("leaves markdown negotiation on / to the Vercel rewrite so the ISR cache stays HTML", async () => {
    const { input, resolve, resolved } = createInput({ pathname: "/", accept: MARKDOWN_ACCEPT });

    expect(await handle(input)).toBe(resolved);
    expect(resolve).toHaveBeenCalledTimes(1);
  });
});
