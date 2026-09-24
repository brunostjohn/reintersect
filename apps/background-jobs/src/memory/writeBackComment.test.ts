import type { WriteBackItem } from "#memory/writeBackContext";
import type { WriteBackMention } from "#memory/writeBackMentions";
import { describe, expect, it } from "@effect/vitest";
import {
  renderWriteBackComment,
  WRITE_BACK_HEADER,
  WRITE_BACK_MENTIONS_HEADER,
  writeBackContentHash,
} from "#memory/writeBackComment";

const ORIGIN = "https://app.reintersect.com/circles/all-hands/conversation";

const GITHUB_MARK =
  '<img src="https://app.reintersect.com/brand/reintersect-emoji.png" height="16" alt="" align="absmiddle">';

const DECISION: WriteBackItem = {
  kind: "decision",
  postId: "write-back-decision",
  title: "Digest windows are four hours",
  url: `${ORIGIN}/write-back-decision`,
  owner: "Fabia Becaus",
};

const THREAD: WriteBackItem = {
  kind: "thread",
  postId: "write-back-thread",
  title: "Digest window length",
  url: `${ORIGIN}/write-back-thread`,
  owner: "Bruno St John",
};

const MENTION: WriteBackMention = {
  postId: "write-back-mention",
  title: "Powers, we'd like to ask you something",
  url: `${ORIGIN}/write-back-mention`,
};

const render = (items: ReadonlyArray<WriteBackItem>, mentions: ReadonlyArray<WriteBackMention>) =>
  renderWriteBackComment({ items, mentions, titlePrefix: "" });

describe("renderWriteBackComment", () => {
  it("renders decisions before threads with links and owners", () => {
    expect(render([DECISION, THREAD], [])).toBe(
      [
        WRITE_BACK_HEADER,
        "",
        `- Decision: [Digest windows are four hours](${ORIGIN}/write-back-decision) (owner: Fabia Becaus)`,
        `- Thread: [Digest window length](${ORIGIN}/write-back-thread) (by Bruno St John)`,
      ].join("\n"),
    );
  });

  it("omits the owner when nobody is named", () => {
    expect(render([{ ...THREAD, owner: null }], [])).toBe(
      `${WRITE_BACK_HEADER}\n\n- Thread: [Digest window length](${ORIGIN}/write-back-thread)`,
    );
  });

  it("strips brackets and collapses newlines in a title", () => {
    expect(render([{ ...THREAD, title: " Ship [the] digest\nor wait  a week " }], [])).toContain(
      `- Thread: [Ship the digest or wait a week](${ORIGIN}/write-back-thread)`,
    );
  });

  it("lists the conversations that mention the item under their own heading", () => {
    expect(render([THREAD], [MENTION])).toBe(
      [
        WRITE_BACK_HEADER,
        "",
        `- Thread: [Digest window length](${ORIGIN}/write-back-thread) (by Bruno St John)`,
        "",
        WRITE_BACK_MENTIONS_HEADER,
        "",
        `- [Powers, we'd like to ask you something](${ORIGIN}/write-back-mention)`,
      ].join("\n"),
    );
  });

  it("keeps the mentions alone when no context item survives", () => {
    expect(render([], [MENTION])).toBe(
      `${WRITE_BACK_MENTIONS_HEADER}\n\n- [Powers, we'd like to ask you something](${ORIGIN}/write-back-mention)`,
    );
  });

  it("renders nothing when there is nothing to list", () => {
    expect(render([], [])).toBe("");
  });

  it("puts the workspace emoji shortcode before the context heading when one is present", () => {
    const body = renderWriteBackComment({
      items: [THREAD],
      mentions: [MENTION],
      titlePrefix: ":reintersect:",
    });

    expect(body.startsWith(`:reintersect: ${WRITE_BACK_HEADER}\n`)).toBe(true);
    expect(body).toContain(`\n${WRITE_BACK_MENTIONS_HEADER}\n`);
    expect(writeBackContentHash(body)).not.toBe(writeBackContentHash(render([THREAD], [MENTION])));
  });

  it("leaves the mentions heading alone when the context section is empty", () => {
    expect(
      renderWriteBackComment({ items: [], mentions: [MENTION], titlePrefix: ":reintersect:" }),
    ).toBe(
      `${WRITE_BACK_MENTIONS_HEADER}\n\n- [Powers, we'd like to ask you something](${ORIGIN}/write-back-mention)`,
    );
  });

  it("keeps GitHub's inline image and the heading on one line", () => {
    const body = renderWriteBackComment({
      items: [THREAD],
      mentions: [],
      titlePrefix: GITHUB_MARK,
    });

    expect(body.split("\n")[0]).toBe(`${GITHUB_MARK} ${WRITE_BACK_HEADER}`);
    expect(writeBackContentHash(body)).not.toBe(writeBackContentHash(render([THREAD], [])));
  });
});

describe("writeBackContentHash", () => {
  it("matches the sha256 of the body", () => {
    expect(writeBackContentHash("hello")).toBe(
      "2cf24dba5fb0a30e26e83b2ac5b9e29e1b161e5c1fa7425e73043362938b9824",
    );
  });
});
