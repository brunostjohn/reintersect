import { createRawSnippet } from "svelte";
import { render } from "svelte/server";
import { describe, expect, it } from "vitest";
import ConnectViewerFrame from "./ConnectViewerFrame.svelte";

const snippet = (html: string) => createRawSnippet(() => ({ render: () => html }));

const PAGE = snippet("<p>Page</p>");

const headerOf = (body: string) => body.slice(body.indexOf("<header"), body.indexOf("</header>"));

const themeColorsOf = (head: string) => head.match(/<meta name="theme-color"[^>]*?(?=\/?>)/gu);

describe("ConnectViewerFrame", () => {
  it("renders the header end on the wordmark row, after the home link", () => {
    const { body } = render(ConnectViewerFrame, {
      props: {
        headerEnd: snippet('<span data-testid="header-end">Signed in</span>'),
        children: PAGE,
      },
    });
    const header = headerOf(body);

    expect(header).toContain('data-testid="header-end"');
    expect(header.indexOf("<a")).toBeLessThan(header.indexOf("header-end"));
    expect(body.indexOf("</header>")).toBeLessThan(body.indexOf("<p>Page</p>"));
  });

  it("renders only the wordmark when nothing fills the header end", () => {
    const { body } = render(ConnectViewerFrame, { props: { children: PAGE } });

    expect(headerOf(body)).not.toContain("flex-1");
  });

  it("ends the page with the footer and clears the member pill below it", () => {
    const { body } = render(ConnectViewerFrame, {
      props: { footer: snippet("<p>Made with Reintersect</p>"), children: PAGE },
    });
    const main = body.slice(body.indexOf("<main"), body.indexOf("</main>"));

    expect(main).toContain("pb-[var(--member-pill-clearance,0px)]");
    expect(main.indexOf("<p>Page</p>")).toBeLessThan(main.indexOf("<footer"));
    expect(main).toContain("<p>Made with Reintersect</p>");
  });

  it("follows the colour scheme for the browser chrome by default", () => {
    const { head } = render(ConnectViewerFrame, { props: { children: PAGE } });

    expect(themeColorsOf(head)).toStrictEqual([
      '<meta name="theme-color" media="(prefers-color-scheme: light)" content="#ffffff"',
      '<meta name="theme-color" media="(prefers-color-scheme: dark)" content="#09090b"',
    ]);
  });

  it("uses one theme colour in place of the scheme pair when given", () => {
    const { head } = render(ConnectViewerFrame, {
      props: { themeColor: "#09090b", children: PAGE },
    });

    expect(themeColorsOf(head)).toStrictEqual(['<meta name="theme-color" content="#09090b"']);
  });
});
