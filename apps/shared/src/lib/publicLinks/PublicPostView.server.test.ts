import type { PublicLinkWire } from "./types";
import { MARA_REPLY } from "@reintersect/connect-svelte/fixtures";
import { m } from "@reintersect/copy/messages";
import { render } from "svelte/server";
import { describe, expect, it, vi } from "vitest";
import PublicLinkViewHost from "./PublicLinkViewHost.test.svelte";
import { PUBLIC_LINK_STORY_FIXTURES } from "./publicLinkStoryFixture";
import { snapshotRepliesQuery } from "./snapshotReplies";

const page = vi.hoisted(() => {
  const token = "Ev7uQf3cWzq2LpN5sXk8Yb1TmR9aHd4GjC6oVe0iUyA";

  return {
    url: new URL(`https://shared.reintersect.com/post/${token}`),
    params: { kind: "post", token },
  };
});

vi.mock("$app/state", () => ({ page }));

const { post, postWithoutReplies, decision } = PUBLIC_LINK_STORY_FIXTURES;

const REPLY_TEXT = "We see the same stall on our replica when the sweep overlaps.";

const renderBody = (link: PublicLinkWire) =>
  render(PublicLinkViewHost, { props: { link } }).body.replaceAll(/<!--[\s\S]*?-->/gu, "");

const headingOf = (body: string) => /<h1[^>]*>([\s\S]*?)<\/h1>/u.exec(body)?.[1]?.trim();

describe("public post and decision views on the server", () => {
  it("renders the post's title as the page heading and its replies, with no composer", () => {
    const body = renderBody(post);

    expect(headingOf(body)).toBe(post.payload.conversation.title);
    expect(body).toContain(m.connect_viewer_activity());
    expect(body).toContain(REPLY_TEXT);
    expect(body).not.toContain('data-testid="connect-viewer-composer-slot"');
  });

  it("ends the post after its reactions when replies were left out", () => {
    const body = renderBody(postWithoutReplies);

    expect(headingOf(body)).toBe(postWithoutReplies.payload.conversation.title);
    expect(body).not.toContain(m.connect_viewer_activity());
    expect(body).not.toContain(REPLY_TEXT);
    expect(body).not.toContain('data-testid="connect-viewer-composer-slot"');
  });

  it("leaves out an empty Activity section when the post had no replies yet", () => {
    const body = renderBody({
      ...post,
      payload: {
        conversation: { ...post.payload.conversation, replyCount: 0 },
        replies: post.payload.replies && { ...post.payload.replies, items: [] },
      },
    });

    expect(body).not.toContain(m.connect_viewer_activity());
  });

  it("renders the decision's title as the page heading, followed by the post it came from", () => {
    const body = renderBody(decision);
    const from = m.public_links_viewer_decision_from({ title: decision.payload.post.title });

    expect(headingOf(body)).toBe(decision.payload.decision.title);
    expect(body).toMatch(new RegExp(`</h1>\\s*<p[^>]*>\\s*${from}\\s*</p>`, "u"));
  });
});

describe("snapshotRepliesQuery", () => {
  const { replies } = post.payload;

  const anchorsFor = (replyId: string | null) =>
    snapshotRepliesQuery({ token: page.params.token, replies, replyId })
      .select?.({ pages: [replies], pageParams: [null] })
      .pages.map(({ anchorId }) => anchorId);

  it("anchors the frozen page on a reply the link's hash names", () => {
    expect(anchorsFor(MARA_REPLY.id)).toEqual([MARA_REPLY.id]);
  });

  it("leaves the page unanchored for no hash or a reply the snapshot doesn't hold", () => {
    expect(anchorsFor(null)).toEqual([null]);
    expect(anchorsFor("reply_elsewhere")).toEqual([null]);
  });
});
