import type { JSONContent } from "@tiptap/core";
import { render } from "svelte/server";
import { describe, expect, it, vi } from "vitest";
import BlockUiDataStoryHarness from "#svelte/nodes/blockUi/data/BlockUiDataStoryHarness.svelte";
import { node } from "#svelte/nodes/blockUi/data/storyNodes.ts";

vi.mock("#svelte/nodes/blockUi/data/chart/Chart.svelte", () => ({ default: vi.fn() }));

const html = (...content: ReadonlyArray<JSONContent>) =>
  render(BlockUiDataStoryHarness, { props: { content } }).body.replace(/<!--[\s\S]*?-->/gu, "");

describe("File", () => {
  it("renders a download row with name, type tag and size", () => {
    const body = html(
      node("uiFile", {
        name: "Q3 board report.pdf",
        href: "https://files.example.com/q3.pdf",
        sizeBytes: 2_480_000,
        mimeType: "application/pdf",
      }),
    );

    expect(body).toMatch(/<a[^>]*href="https:\/\/files.example.com\/q3.pdf"[^>]*target="_blank"/u);
    expect(body).toContain('aria-label="Download Q3 board report.pdf (opens in a new tab)"');
    expect(body).toMatch(/data-title-link[^>]*>[\s\S]*Q3 board report.pdf[\s\S]*<\/a>/u);
    expect(body).not.toContain("absolute inset-0");
    expect(body).toMatch(/data-file-tag[^>]*>PDF</u);
    expect(body).toContain(">2.5 MB<");
  });

  it("takes the tag from the MIME type before the name", () => {
    const body = html(
      node("uiFile", {
        name: "1.7976931348623157e+308",
        href: "https://files.example.com/export",
        mimeType: "text/csv",
      }),
    );

    expect(body).toMatch(/data-file-tag[^>]*>CSV</u);
  });

  it("shows no tag for an unknown type", () => {
    const body = html(
      node("uiFile", { name: "notes.weird", href: "https://files.example.com/notes.weird" }),
    );

    expect(body).not.toContain("data-file-tag");
  });

  it("renders nothing for a non-https link", () => {
    expect(
      html(node("uiFile", { name: "notes.txt", href: "http://files.example.com/notes.txt" })),
    ).not.toContain('data-type="uiFile"');
  });
});
