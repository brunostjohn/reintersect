import type { PublicLinkWire } from "$lib/publicLinks/types";
import { MARA } from "@reintersect/connect-svelte/fixtures";
import { m } from "@reintersect/copy/messages";
import { formatFileSize } from "@reintersect/ui/file-preview";
import { render } from "svelte/server";
import { describe, expect, it } from "vitest";
import { PUBLIC_LINK_STORY_FIXTURES } from "$lib/publicLinks/publicLinkStoryFixture";
import PublicChatViewHost from "./PublicChatViewHost.test.svelte";

const { chat, multiParticipantChat } = PUBLIC_LINK_STORY_FIXTURES;

const SECOND_PROMPT =
  "Open a pull request that turns the flag on for staging, and update the rollback runbook.";

type ChatLink = Extract<PublicLinkWire, { kind: "agentChat" }>;

const renderBody = (link: ChatLink) =>
  render(PublicChatViewHost, { props: { link } }).body.replaceAll(/<!--[\s\S]*?-->/gu, "");

const promptsOf = (body: string) =>
  Array.from(
    body.matchAll(/data-chat-prompt[\s\S]*?(?=data-chat-answer|$)/gu),
    ([prompt]) => prompt,
  );

describe("PublicChatView on the server", () => {
  it("leaves the title and the byline to the page's masthead", () => {
    expect(renderBody(chat)).not.toContain("<h1");
  });

  it("renders the first window of a very long chat on the server", () => {
    const turns = Array.from({ length: 20 }, (_, round) =>
      multiParticipantChat.payload.turns.map((turn) => ({ ...turn, id: `${turn.id}_${round}` })),
    ).flat();
    const body = renderBody({
      ...multiParticipantChat,
      payload: { ...multiParticipantChat.payload, turns },
    });

    expect(body).toContain('id="chat-turn-turn_0_0"');
    expect(body).not.toContain(`id="chat-turn-${turns.at(-1)?.id}"`);
    expect(body.split("data-chat-turn").length - 1).toBeLessThan(turns.length);
  });

  it("renders each prompt in a bubble and the answer's markdown in full", () => {
    const body = renderBody(chat);

    expect(body).toContain(SECOND_PROMPT);
    expect(body).toMatch(/<h2[^>]*>\s*Where the stall stands\s*<\/h2>/u);
  });

  it("keeps a two-step run inline and collapses a six-step run into a summary", () => {
    const [, stallAnswer = "", pullRequestAnswer = ""] = renderBody(chat).split("data-chat-answer");

    expect(stallAnswer).not.toContain("<details");
    expect(stallAnswer).toContain("data-chat-steps");
    expect(stallAnswer).toContain("Searched Reintersect");
    expect(stallAnswer).toContain("×2");

    expect(pullRequestAnswer).toMatch(
      new RegExp(`<summary[^>]*>\\s*${m.public_links_viewer_steps({ count: 10 })}`, "u"),
    );
    expect(pullRequestAnswer).toMatch(
      /<details[^>]*>[\s\S]*Opened a pull request[\s\S]*<\/details>/u,
    );
    expect(pullRequestAnswer).not.toMatch(/<details[^>]*\sopen/u);
  });

  it("renders a prompt's images, video poster and a downloadable file under the bubble", () => {
    const [firstPrompt = ""] = promptsOf(renderBody(chat));
    const report = chat.payload.resources.files.filereport;

    expect(firstPrompt).toContain('src="https://picsum.photos/seed/public-trace/1200/800?w=');
    expect(firstPrompt).toContain('src="https://picsum.photos/seed/public-graph/1200/800?w=');
    expect(firstPrompt).toContain('src="https://picsum.photos/seed/public-repro/1200/800"');
    expect(firstPrompt).toContain(m.public_links_viewer_video());
    expect(firstPrompt).toContain(
      'href="https://api.reintersect.test/public-links/story/files/filereport?download=1"',
    );
    expect(firstPrompt).toContain(
      `aria-label="${m.public_links_viewer_download({ name: report.name })}"`,
    );
    expect(firstPrompt).toContain(formatFileSize(report.size));
  });

  it("renders a prompt whose shared snapshot turned a reference chip into a link", () => {
    const content = {
      type: "doc",
      content: [
        {
          type: "paragraph",
          content: [
            { type: "text", text: "how many lines are in " },
            {
              type: "text",
              text: "hexclave/hexclave",
              marks: [{ type: "link", attrs: { href: "https://github.com/hexclave/hexclave" } }],
            },
          ],
        },
      ],
    };
    const turns = chat.payload.turns.map((turn, index) =>
      index === 0 && turn._tag === "user" ? { ...turn, content } : turn,
    );
    const [prompt = ""] = promptsOf(renderBody({ ...chat, payload: { ...chat.payload, turns } }));

    expect(prompt).toMatch(/<a[^>]*href="https:\/\/github\.com\/hexclave\/hexclave"[^>]*>/u);
    expect(prompt).toContain("hexclave/hexclave</a>");
  });

  it("names each prompt's author only when more than one person wrote in the chat", () => {
    const single = promptsOf(renderBody(chat));
    const multi = promptsOf(renderBody(multiParticipantChat));

    expect(single).toHaveLength(2);
    expect(single.filter((prompt) => prompt.includes(MARA.name))).toEqual([]);
    expect(multi.map((prompt) => /<span[^>]*>\s*([^<]+?)\s*<\/span>/u.exec(prompt)?.[1])).toEqual([
      MARA.name,
      "Dev Patel",
      "Lena Ortiz",
    ]);
  });
});
