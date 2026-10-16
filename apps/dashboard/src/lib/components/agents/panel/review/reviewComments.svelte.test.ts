import type { ReviewCommentInput } from "./reviewComments.svelte";
import type { ReviewComment } from "./types.ts";
import { mutators } from "@reintersect/zero";
import { REVIEW_COMMENT_LIMIT } from "@reintersect/zero/mutations";
import { flushSync } from "svelte";
import { toast } from "svelte-sonner";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ReviewComments } from "./reviewComments.svelte";

interface MutationDefinition {
  readonly mutator: unknown;
}

interface EditArgs {
  readonly id: string;
  readonly body: string;
}

interface RemoveArgs {
  readonly ids: ReadonlyArray<string>;
}

class SyncedComments {
  rows = $state.raw<ReadonlyArray<ReviewComment>>([]);
}

const synced = new SyncedComments();

const sent = vi.fn();

const applyMutation = (mutator: unknown, args: unknown) => {
  sent(mutator, args);

  if (mutator === mutators.reviewComment.add) {
    const comment = args as ReviewComment;

    if (!synced.rows.some(({ id }) => id === comment.id)) synced.rows = [...synced.rows, comment];
  }

  if (mutator === mutators.reviewComment.edit) {
    const { id, body } = args as EditArgs;

    synced.rows = synced.rows.map((comment) =>
      comment.id === id ? { ...comment, body } : comment,
    );
  }

  if (mutator === mutators.reviewComment.remove) {
    const { ids } = args as RemoveArgs;

    synced.rows = synced.rows.filter(({ id }) => !ids.includes(id));
  }

  return Promise.resolve();
};

vi.mock("$lib/components/zero", () => ({
  useZeroQuery: () => ({
    get current() {
      return synced.rows;
    },
  }),
  useZeroMutation: (definition: () => MutationDefinition) => ({
    mutate: (args: unknown) => applyMutation(definition().mutator, args),
  }),
}));

vi.mock("svelte-sonner", () => ({ toast: { error: vi.fn() } }));

const input = (overrides: Partial<ReviewCommentInput> = {}): ReviewCommentInput => ({
  path: "src/index.ts",
  side: "additions",
  startLine: 4,
  endLine: 4,
  excerpt: ["export {};"],
  body: "  Drop this export.  ",
  ...overrides,
});

const store = () => {
  const state = $state<{ conversationId: string | undefined }>({
    conversationId: "conversation-a",
  });
  const onReveal = vi.fn();
  const comments = new ReviewComments({ conversationId: () => state.conversationId, onReveal });

  return { state, comments, onReveal };
};

const settled = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

beforeEach(() => {
  synced.rows = [];
  sent.mockClear();
  vi.mocked(toast.error).mockClear();
});

describe("ReviewComments", () => {
  it("saves trimmed comments to the conversation they were written in and ignores blank ones", () => {
    const { state, comments } = store();

    const added = comments.add(input());

    expect(added).toMatchObject({ conversationId: "conversation-a", body: "Drop this export." });
    expect(sent).toHaveBeenCalledExactlyOnceWith(mutators.reviewComment.add, added);
    expect(comments.add(input({ body: "   " }))).toBeUndefined();
    expect(comments.items).toStrictEqual([added]);

    state.conversationId = "conversation-b";

    expect(comments.items).toStrictEqual([]);

    state.conversationId = undefined;

    expect(comments.add(input())).toBeUndefined();
    expect(sent).toHaveBeenCalledTimes(1);
  });

  it("shows a comment written on another device as soon as it syncs", () => {
    const { comments } = store();
    const seen: Array<ReadonlyArray<string>> = [];
    const stop = $effect.root(() => {
      $effect(() => {
        seen.push(comments.items.map(({ body }) => body));
      });
    });

    flushSync();
    synced.rows = [
      { ...input({ body: "From my phone." }), id: "elsewhere", conversationId: "conversation-a" },
    ];
    flushSync();
    comments.add(input({ body: "From this laptop." }));
    flushSync();
    stop();

    expect(seen).toStrictEqual([[], ["From my phone."], ["From my phone.", "From this laptop."]]);
  });

  it.each([
    { location: "different lines in the same file", lines: [4, 9, 14] },
    { location: "the same file and line", lines: [4, 4, 4] },
  ])("keeps multiple comments on $location", ({ lines }) => {
    const { comments } = store();
    const added = lines.map((line) => comments.add(input({ startLine: line, endLine: line })));

    expect(added).not.toContain(undefined);
    expect(new Set(added.map((comment) => comment?.id)).size).toBe(3);
    expect(comments.items).toStrictEqual(added);
    expect(synced.rows).toStrictEqual(added);
    expect(sent).toHaveBeenCalledTimes(3);
  });

  it("independently edits and removes comments on the same file and line", () => {
    const { comments } = store();
    const first = comments.add(input());
    const second = comments.add(input({ body: "A second comment." }));
    const third = comments.add(input({ body: "A third comment." }));

    if (first === undefined || second === undefined || third === undefined)
      throw new Error("comments were not added");

    comments.update(first.id, " Keep it, but rename it. ");

    expect(comments.items).toStrictEqual([
      { ...first, body: "Keep it, but rename it." },
      second,
      third,
    ]);

    comments.update(second.id, " A second thought. ");
    comments.update(third.id, "   ");

    expect(comments.items).toStrictEqual([
      { ...first, body: "Keep it, but rename it." },
      { ...second, body: "A second thought." },
      third,
    ]);
    expect(sent).not.toHaveBeenCalledWith(mutators.reviewComment.edit, {
      id: third.id,
      body: "",
    });

    comments.remove(second.id);

    expect(comments.items).toStrictEqual([{ ...first, body: "Keep it, but rename it." }, third]);
    expect(sent).toHaveBeenLastCalledWith(mutators.reviewComment.remove, {
      ids: [second.id],
    });

    comments.remove(first.id);

    expect(comments.items).toStrictEqual([third]);
    expect(sent).toHaveBeenLastCalledWith(mutators.reviewComment.remove, {
      ids: [first.id],
    });
  });

  it("takes and restores every comment on the same file and line when sending fails", () => {
    const { comments } = store();
    const added = [
      comments.add(input()),
      comments.add(input({ body: "A second comment." })),
      comments.add(input({ body: "A third comment." })),
    ];

    const taken = comments.take();

    expect(taken).toHaveLength(3);
    expect(taken).toStrictEqual(added);
    expect(comments.items).toStrictEqual([]);
    expect(comments.take()).toStrictEqual([]);
    expect(synced.rows).toStrictEqual(added);

    comments.restore(taken);
    comments.restore(taken);

    expect(comments.items).toStrictEqual(added);
    expect(comments.take()).toStrictEqual(taken);
    expect(sent).toHaveBeenCalledTimes(3);
  });

  it("deletes comments once their message is sent and keeps one that arrived meanwhile", async () => {
    const { comments } = store();

    comments.add(input());

    const taken = comments.take();
    const late = comments.add(input({ path: "src/late.ts" }));

    comments.discard(taken);
    await settled();

    expect(sent).toHaveBeenLastCalledWith(mutators.reviewComment.remove, {
      ids: taken.map(({ id }) => id),
    });
    expect(synced.rows).toStrictEqual([late]);
    expect(comments.items).toStrictEqual([late]);

    comments.discard([]);

    expect(sent).toHaveBeenCalledTimes(3);
  });

  it("puts a comment back if deleting it after a send did not go through", async () => {
    const { comments } = store();

    comments.add(input());

    const taken = comments.take();

    comments.discard(taken);
    await settled();
    synced.rows = [...taken];

    expect(comments.items).toStrictEqual(taken);
  });

  it("stops at the comment limit and says so", () => {
    const { comments } = store();

    synced.rows = Array.from({ length: REVIEW_COMMENT_LIMIT }, (_, index) => ({
      ...input(),
      id: `comment-${index}`,
      conversationId: "conversation-a",
    }));

    expect(comments.add(input())).toBeUndefined();
    expect(sent).not.toHaveBeenCalled();
    expect(toast.error).toHaveBeenCalledOnce();
  });

  it("keeps a long selection's excerpt within what the server accepts", () => {
    const { comments } = store();
    const added = comments.add(
      input({ excerpt: Array.from({ length: 500 }, () => "x".repeat(5000)) }),
    );

    expect(added?.excerpt).toHaveLength(200);
    expect(added?.excerpt[0]).toHaveLength(2000);
  });

  it("asks to reveal a comment and lets the review tab consume the request once", () => {
    const { comments, onReveal } = store();
    const added = comments.add(input());

    if (added === undefined) throw new Error("comment was not added");

    comments.reveal("missing");
    comments.reveal(added.id);

    const request = comments.revealRequest;

    expect(onReveal).toHaveBeenCalledExactlyOnceWith(added);
    expect(request?.comment).toBe(added);

    comments.consumeReveal((request?.nonce ?? 0) + 1);

    expect(comments.revealRequest).toBe(request);

    comments.consumeReveal(request?.nonce ?? 0);

    expect(comments.revealRequest).toBeUndefined();
  });
});
