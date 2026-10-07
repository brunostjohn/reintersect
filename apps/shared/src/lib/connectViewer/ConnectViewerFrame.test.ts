import { createRawSnippet } from "svelte";
import { render } from "svelte/server";
import { describe, expect, it } from "vitest";
import ConnectViewerFrame from "./ConnectViewerFrame.svelte";

const snippet = (html: string) => createRawSnippet(() => ({ render: () => html }));

const PAGE = snippet("<p>Page</p>");

const headerOf = (body: string) => body.slice(body.indexOf("<header"), body.indexOf("</header>"));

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
});
