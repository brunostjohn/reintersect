import { describe, expect, it } from "vitest";
import { buildSlackMessageDocument } from "./slackMessageDocuments";

type SlackMessageRow = Parameters<typeof buildSlackMessageDocument>[0];

type SlackReplyRow = Parameters<typeof buildSlackMessageDocument>[1][number];

const message = (overrides: Partial<SlackMessageRow> = {}): SlackMessageRow => ({
  id: "sam_1",
  organizationId: "org-1",
  importId: "import-1",
  teamId: "team-1",
  slackChannelId: "C_ENG",
  slackChannelName: "eng",
  ts: "1785578400.000100",
  kind: "message",
  plainText: "Deploy is stuck\n\non the migration step",
  replyCount: 0,
  postId: null,
  createdAt: new Date("2026-08-01T10:00:00.000Z"),
  author: { displayName: "Kai", realName: "Kai Moreno", avatarUrl: "https://cdn.test/kai.png" },
  ...overrides,
});

const reply = (text: string, displayName: string): SlackReplyRow => ({
  importId: "import-1",
  slackChannelId: "C_ENG",
  threadTs: "1785578400.000100",
  plainText: text,
  author: { displayName, realName: "", avatarUrl: null },
});

describe("buildSlackMessageDocument", () => {
  it("describes a channel message with its circle, author and Slack time", () => {
    expect(buildSlackMessageDocument(message(), [])).toEqual({
      id: "sam_1",
      orgId: "org-1",
      teamId: "team-1",
      importId: "import-1",
      circle: "team-1",
      slackChannelName: "eng",
      authorName: "Kai",
      authorKind: "imported",
      authorAvatarUrl: "https://cdn.test/kai.png",
      kind: "message",
      text: "Deploy is stuck on the migration step",
      replyCount: 0,
      createdAt: 1_785_578_400,
    });
  });

  it("folds a thread's replies into the parent's thread text", () => {
    const document = buildSlackMessageDocument(
      message({ kind: "threadParent", replyCount: 2, postId: "post-1" }),
      [reply("Looking now", "lin"), reply("Fixed   in #42", "")],
    );

    expect(document).toMatchObject({
      kind: "threadParent",
      postId: "post-1",
      replyCount: 2,
      threadText: "Kai: Deploy is stuck on the migration step\nlin: Looking now\nFixed in #42",
    });
  });

  it("keeps thread text off replies and plain messages", () => {
    const document = buildSlackMessageDocument(message({ kind: "threadReply" }), [
      reply("ignored", "lin"),
    ]);

    expect(document).not.toHaveProperty("threadText");
    expect(document).not.toHaveProperty("postId");
  });

  it("falls back to the real name and drops a missing avatar", () => {
    const document = buildSlackMessageDocument(
      message({ author: { displayName: " ", realName: "Kai Moreno", avatarUrl: null } }),
      [],
    );

    expect(document.authorName).toBe("Kai Moreno");
    expect(document).not.toHaveProperty("authorAvatarUrl");
  });

  it("indexes an authorless message with an empty author name", () => {
    expect(buildSlackMessageDocument(message({ author: null }), []).authorName).toBe("");
  });

  it("caps the message text and the thread text", () => {
    const long = "word ".repeat(2000);
    const document = buildSlackMessageDocument(
      message({ kind: "threadParent", plainText: long }),
      Array.from({ length: 10 }, () => reply(long, "lin")),
    );

    expect(document.text.length).toBeLessThanOrEqual(2000);
    expect(document.threadText?.length).toBeLessThanOrEqual(8000);
  });
});
