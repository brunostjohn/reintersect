import { MARKDOWN_BLOCK_BATCH_SIZE } from "@reintersect/agent-markdown-svelte/parser";
import { lex } from "svelte-streamdown/parser";
import { describe, expect, it } from "vitest";
import { MarkdownPublication } from "./markdownPublication";

describe("MarkdownPublication", () => {
  it("prioritizes existing content and coalesces pending blocks to the latest tokens", () => {
    const publication = new MarkdownPublication(2);
    const original = Array.from({ length: 40 }, (_, offset) => ({
      index: offset + 2,
      tokens: lex(`Block ${offset + 2}`),
    }));
    const latestVisible = lex("Updated visible block");
    const latestPending = lex("Newest pending block");

    publication.enqueue({ length: 42, changes: original });
    publication.enqueue({
      length: 42,
      changes: [{ index: 40, tokens: lex("Outdated pending block") }],
    });
    publication.enqueue({
      length: 42,
      changes: [
        { index: 0, tokens: latestVisible },
        { index: 40, tokens: latestPending },
      ],
    });

    const first = publication.take();

    expect(first?.changes).toHaveLength(MARKDOWN_BLOCK_BATCH_SIZE);
    expect(first?.changes[0]).toEqual({ index: 0, tokens: latestVisible });
    expect(first?.changes[0]?.tokens).toBe(latestVisible);
    expect(first?.changes[1]?.tokens).toBe(original[0]?.tokens);

    const rest = Array.from({ length: 5 }, () => publication.take()).flatMap(
      (patch) => patch?.changes ?? [],
    );
    const lastPending = rest.find((change) => change.index === 40);

    expect(lastPending?.tokens).toBe(latestPending);
    expect(rest).toHaveLength(33);
    expect(publication.hasPending).toBe(false);
  });

  it("drops obsolete pending blocks on replacement and publishes an empty final document", () => {
    const publication = new MarkdownPublication(0);

    publication.enqueue({
      length: 50,
      changes: Array.from({ length: 50 }, (_, index) => ({ index, tokens: lex(`Old ${index}`) })),
    });
    publication.take();
    publication.enqueue({ length: 1, changes: [{ index: 0, tokens: lex("Replacement") }] });

    expect(publication.take()).toEqual({
      length: 1,
      changes: [{ index: 0, tokens: lex("Replacement") }],
    });
    expect(publication.hasPending).toBe(false);

    publication.enqueue({ length: 0, changes: [] });

    expect(publication.take()).toEqual({ length: 0, changes: [] });
    expect(publication.hasPending).toBe(false);
  });

  it("releases pending token references when its scope closes", () => {
    const publication = new MarkdownPublication(0);

    publication.enqueue({ length: 1, changes: [{ index: 0, tokens: lex("Pending source") }] });
    publication.clear();

    expect(publication.hasPending).toBe(false);
    expect(publication.take()).toBeUndefined();
  });
});
