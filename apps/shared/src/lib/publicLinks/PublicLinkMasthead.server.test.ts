import type { PublicLinkWire } from "./types";
import { MARA } from "@reintersect/connect-svelte/fixtures";
import { m } from "@reintersect/copy/messages";
import { render } from "svelte/server";
import { describe, expect, it } from "vitest";
import PublicLinkMasthead from "./PublicLinkMasthead.svelte";
import { PUBLIC_LINK_STORY_FIXTURES } from "./publicLinkStoryFixture";
import { PUBLIC_STORY_STORY_FIXTURES } from "./publicStoryStoryFixture";

const { chat, post, decision } = PUBLIC_LINK_STORY_FIXTURES;

const SNAPSHOT_DATE = "Oct 7, 2026";

const renderBody = (link: PublicLinkWire) =>
  render(PublicLinkMasthead, { props: { link } }).body.replaceAll(/<!--[\s\S]*?-->/gu, "");

const textOf = (html: string) =>
  html
    .replaceAll(/<title>[\s\S]*?<\/title>/gu, "")
    .replaceAll(/<[^>]*>/gu, " ")
    .replaceAll(/\s+/gu, " ")
    .trim();

const metaOf = (body: string) => /data-public-link-meta[^>]*>([\s\S]*)<\/p>/u.exec(body)?.[1] ?? "";

const metaTextOf = (body: string) => textOf(metaOf(body)).replace(/^· /u, "");

const prefix = (line: string) => line.slice(0, line.indexOf(MARA.name)).trim();

describe("PublicLinkMasthead on the server", () => {
  it("reads workspace, title, then one byline of harness, owner and date on a chat", () => {
    const body = renderBody(chat);
    const [beforeTitle = "", afterTitle = ""] = body.split("</h1>");
    const [, title = ""] = /<h1[^>]*>([\s\S]*?)$/u.exec(beforeTitle) ?? [];
    const meta = metaOf(afterTitle);
    const metaText = metaTextOf(afterTitle);

    expect(textOf(beforeTitle)).toContain(chat.workspace.name);
    expect(title).toMatch(/^\s*<span[^>]*aria-hidden="true"[^>]*>[\s\S]*blobatar-avatar/u);
    expect(textOf(title)).toBe(chat.link.title);
    expect(meta).toMatch(
      new RegExp(
        `<svg[^>]*aria-hidden="true"[^>]*>\\s*<title>${m.agents_icon_claude()}</title>[\\s\\S]*?</svg>[\\s\\S]*?${m.public_links_viewer_harness_claude_code()}`,
        "u",
      ),
    );
    expect(metaText).toMatch(
      new RegExp(
        `^${m.public_links_viewer_harness_claude_code()} ${prefix(m.public_links_viewer_chat_with({ name: MARA.name }))} .*${MARA.name} · ${SNAPSHOT_DATE}$`,
        "u",
      ),
    );
    expect(textOf(body).split(MARA.name)).toHaveLength(2);
    expect(body).toContain(`datetime="${chat.link.snapshotAt}"`);
  });

  it("starts the byline with the owner when the chat ran on the Reintersect agent", () => {
    const metaText = metaTextOf(
      renderBody({
        ...chat,
        payload: { ...chat.payload, agent: { ...chat.payload.agent, harness: null } },
      }),
    );

    expect(metaText).toMatch(
      new RegExp(
        `^${prefix(m.public_links_viewer_chat_with_start({ name: MARA.name }))} .*${MARA.name} · ${SNAPSHOT_DATE}$`,
        "u",
      ),
    );
    expect(metaText).not.toContain(chat.payload.agent.name);
  });

  it("names who shared a post someone else wrote, with the circle beside the workspace", () => {
    const body = renderBody(post);
    const metaText = metaTextOf(body);

    expect(textOf(body)).toContain(
      `${post.workspace.name} · ${post.circle.emoji} ${post.circle.name} `,
    );
    expect(body).not.toContain("<h1");
    expect(metaText).toMatch(
      new RegExp(
        `^${prefix(m.public_links_viewer_shared_by({ name: MARA.name }))} .*${MARA.name} · ${SNAPSHOT_DATE}$`,
        "u",
      ),
    );
  });

  it("keeps only the date when the post's author shared it", () => {
    const { author } = post.payload.conversation;
    const metaText = metaTextOf(renderBody({ ...post, sharer: author }));

    expect(metaText).toBe(m.public_links_viewer_shared_on({ date: SNAPSHOT_DATE }));
    expect(metaText).not.toContain(author.name);
  });

  it("names who shared a story, with its circle beside the workspace and no title of its own", () => {
    const { story } = PUBLIC_STORY_STORY_FIXTURES;
    const body = renderBody(story);

    expect(textOf(body)).toContain(
      `${story.workspace.name} · ${story.circle.emoji} ${story.circle.name} `,
    );
    expect(body).not.toContain("<h1");
    expect(metaTextOf(body)).toMatch(
      new RegExp(
        `^${prefix(m.public_links_viewer_shared_by({ name: MARA.name }))} .*${MARA.name} · Oct 24, 2026$`,
        "u",
      ),
    );
  });

  it("names who shared a decision", () => {
    expect(metaTextOf(renderBody(decision))).toMatch(
      new RegExp(
        `^${prefix(m.public_links_viewer_shared_by({ name: MARA.name }))} .*${MARA.name} · ${SNAPSHOT_DATE}$`,
        "u",
      ),
    );
  });
});
