import type { ViewResources } from "@reintersect/connect-svelte/types";
import { AARON, CONVERSATION } from "@reintersect/connect-svelte/fixtures";
import { connectViewMentionKey } from "@reintersect/effect/schema/connectView";
import { Array, Option } from "effect";
import { render } from "svelte/server";
import { describe, expect, it } from "vitest";
import { PUBLIC_LINK_STORY_FIXTURES } from "$lib/publicLinks/publicLinkStoryFixture";
import ChatMarkdownHost from "./ChatMarkdownHost.test.svelte";

const CHAT = PUBLIC_LINK_STORY_FIXTURES.chat.payload;

const [STALL_ANSWER = ""] = Array.flatMap(CHAT.turns, (turn) =>
  turn._tag === "assistant"
    ? Array.filterMap(turn.parts, (part) =>
        part._tag === "text" ? Option.some(part.markdown) : Option.none(),
      )
    : [],
);

const renderMarkdown = (content: string, resources: ViewResources = CHAT.resources) =>
  render(ChatMarkdownHost, { props: { content, resources } }).body.replaceAll(
    /<!--[\s\S]*?-->/gu,
    "",
  );

describe("ChatMarkdown on the server", () => {
  it("renders the answer's heading, table, callout and mention names into the page HTML", () => {
    const html = renderMarkdown(STALL_ANSWER);

    expect(html).toMatch(/<h2[^>]*>\s*Where the stall stands\s*<\/h2>/u);
    expect(html).toMatch(/<table[\s>]/u);
    expect(html).toContain("Stalls this week");
    expect(html).toContain("Keep the old snapshot");
    expect(html).toContain(AARON.name);
    expect(html).toContain(CONVERSATION.title);
  });

  it("keeps a mention that opens a paragraph inline with the sentence after it", () => {
    const html = renderMarkdown(`<Mention type="person" id="${AARON.id}" /> traced the stall.`);
    const [paragraph = ""] = /<p[\s>][\s\S]*?<\/p>/u.exec(html) ?? [];

    expect(paragraph).toMatch(/data-mention-type="person"/u);
    expect(paragraph).toContain(AARON.name);
    expect(paragraph).toContain("traced the stall.");
  });

  it("shows a person's face in the mention when they have no photo", () => {
    const html = renderMarkdown(`Ask <Mention type="person" id="${AARON.id}" /> first.`);
    const [chip = ""] =
      /<span[^>]*data-mention-type="person"[\s\S]*?<\/span>\s*<span[^>]*truncate/u.exec(html) ?? [];

    expect(chip).toMatch(/<svg[\s>]/u);
  });

  it("names a target the snapshot hides with its neutral label", () => {
    const html = renderMarkdown('Planned in <Mention type="circle" id="circle_private" />.', {
      ...CHAT.resources,
      mentions: {
        [connectViewMentionKey({ itemType: "circle", id: "circle_private" })]: {
          kind: "hidden",
          label: "a private circle",
        },
      },
    });

    expect(html).toMatch(/<span[^>]*data-mention-type="hidden"[^>]*>[\s\S]*a private circle/u);
    expect(html).not.toContain("circle_private");
  });

  it("resolves image asset ids through the snapshot's files and skips unknown ones", () => {
    const html = renderMarkdown(
      '<Image assetId="filegraph" title="lag-graph.png" alt="Lag graph" />\n\n<Image assetId="filegone" alt="Gone" />',
      { ...CHAT.resources, files: { filegraph: CHAT.resources.files.filegraph } },
    );

    expect(html).toMatch(
      /<img[^>]*src="https:\/\/picsum\.photos\/seed\/public-graph\/[^"]*"[^>]*alt="Lag graph"/u,
    );
    expect(html).not.toContain('alt="Gone"');
  });

  it("links a citation out to its https source by hostname", () => {
    const html = renderMarkdown(STALL_ANSWER);
    const [anchor = ""] = /<a[^>]*data-agent-citation[^>]*>[\s\S]*?<\/a>/u.exec(html) ?? [];

    expect(anchor).toContain('href="https://redis.io/docs/latest/develop/reference/eviction/"');
    expect(anchor).toContain('target="_blank"');
    expect(anchor).toContain('rel="noopener noreferrer nofollow ugc"');
    expect(anchor).toContain("redis.io");
  });

  it("renders a citation that is not https as nothing", () => {
    const html = renderMarkdown('Claim. <Cite url="http://example.com/source" />');

    expect(html).toContain("Claim.");
    expect(html).not.toContain("example.com");
  });

  it("opens prose links in a new tab without passing on referrer or ranking", () => {
    const html = renderMarkdown("Read [the runbook](https://example.com/runbook) first.");

    expect(html).toMatch(
      /<a[^>]*href="https:\/\/example\.com\/runbook"[^>]*rel="noopener noreferrer nofollow ugc"/u,
    );
  });

  it("keeps links into the app as plain text", () => {
    const html = renderMarkdown("See [the rollout post](/circles/infra/conversation/rollout).");

    expect(html).toContain("the rollout post");
    expect(html).not.toMatch(/<a[\s>]/u);
  });

  it("drops tags the public page has no component for", () => {
    const html = renderMarkdown(
      'Before <Preview url="https://example.com/preview" /> after.\n\n<FileDownload attachmentId="clx123" label="Report" />',
    );

    expect(html).toContain("Before");
    expect(html).toContain("after.");
    expect(html).not.toContain("example.com");
    expect(html).not.toContain("Report");
    expect(html).not.toMatch(/Preview|FileDownload/u);
  });

  it("never renders raw HTML or script URLs from the markdown", () => {
    const html = renderMarkdown(
      [
        "<script>alert(1)</script>",
        "",
        'Safe text <img src="x" onerror="alert(1)"> and [a link](javascript:alert(1)).',
      ].join("\n"),
    );

    expect(html).toContain("Safe text");
    expect(html).not.toMatch(/<script[\s>]/u);
    expect(html).not.toContain("onerror");
    expect(html).not.toContain("javascript:");
  });
});
