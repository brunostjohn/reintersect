// @vitest-environment jsdom

import type { IntegrationInsertTarget } from "@reintersect/tiptap-svelte";
import { cleanup, render } from "@testing-library/svelte";
import { afterEach, describe, expect, it, vi } from "vitest";
import EditCommentEditor from "./EditCommentEditor.svelte";
import EditPostEditor from "./EditPostEditor.svelte";

const targets = vi.hoisted(() => ({
  read: [] as Array<() => IntegrationInsertTarget | undefined>,
}));

vi.mock("@reintersect/tiptap-svelte", () => ({
  Tiptap: () => undefined,
  createTiptap: () => ({
    editor: { commands: { attachFile: () => true } },
    focus: () => undefined,
    getJSON: () => ({ type: "doc", content: [] }),
    scrollTarget: () => () => undefined,
  }),
  getContentStatus: () => ({ ready: true }),
  setIntegrationInsertTarget: (read: () => IntegrationInsertTarget | undefined) => {
    targets.read.push(read);
  },
  trimJsonContent: (content: unknown) => content,
}));
vi.mock("$lib/mentions/rosterMentionScope.svelte", () => ({
  provideRosterMentions: () => undefined,
}));
vi.mock("$lib/mentions/reintersectMention.svelte", () => ({
  provideReintersectMention: () => undefined,
  sealMentionPinnedItems: () => undefined,
}));
vi.mock("@reintersect/zero", () => ({
  mutators: { comment: { edit: {} }, post: { edit: {} } },
  queries: { polls: { byDocument: () => ({}) } },
}));
vi.mock("$lib/components/zero", () => ({
  useRowSync: () => undefined,
  useZeroMutation: () => ({ isPending: false, mutate: () => undefined }),
  useZeroQuery: () => ({ complete: true, current: [] }),
}));

const ORIGINAL = { type: "doc", content: [] };

afterEach(() => {
  cleanup();
  targets.read = [];
});

describe("edit editors' insert targets", () => {
  it("targets the post's circle and conversation while editing a post", () => {
    render(EditPostEditor, {
      props: {
        postId: "post_1",
        teamId: "circle_1",
        external: false,
        originalContent: ORIGINAL,
        titleEditKey: "post::title::post_1",
        contentEditKey: "post::content::post_1",
      },
    });

    expect(targets.read.map((read) => read())).toStrictEqual([
      { kind: "circle", circleId: "circle_1", conversationId: "post_1" },
    ]);
  });

  it("targets the reply's circle and conversation while editing a reply", () => {
    render(EditCommentEditor, {
      props: {
        commentId: "comment_1",
        postId: "post_1",
        teamId: "circle_1",
        originalContent: ORIGINAL,
        editKey: "comment::comment_1",
      },
    });

    expect(targets.read.map((read) => read())).toStrictEqual([
      { kind: "circle", circleId: "circle_1", conversationId: "post_1" },
    ]);
  });
});
