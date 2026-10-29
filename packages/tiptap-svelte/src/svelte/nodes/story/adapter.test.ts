// @vitest-environment jsdom

import type { StoryEditorAdapter } from "./types.ts";
import { flushSync, mount, unmount } from "svelte";
import { afterEach, describe, expect, it, vi } from "vitest";
import { settledQuery } from "#svelte/adapters/reactiveQuery.ts";
import { getStoryEditorAdapter } from "./adapter.ts";
import StoryEditorAdapterHarness from "./StoryEditorAdapterHarness.test.svelte";
import StoryEditorAdapterProbe from "./StoryEditorAdapterProbe.test.svelte";

const ADAPTER: StoryEditorAdapter = {
  storyId: "story-1",
  audienceLabel: "Acme",
  useGateLabel: () => settledQuery(),
  agentNoun: {
    lower: "agent",
    lowerPlural: "agents",
    title: "Agent",
    titlePlural: "Agents",
    indefinite: "an agent",
  },
};

const mounted: Array<ReturnType<typeof mount>> = [];

afterEach(async () => {
  await Promise.all(mounted.splice(0).map((component) => unmount(component)));
  document.body.replaceChildren();
});

describe("story editor adapter", () => {
  it("hands the provided adapter to components below the provider", () => {
    const onRead = vi.fn();

    mounted.push(
      mount(StoryEditorAdapterHarness, {
        target: document.body,
        props: { adapter: ADAPTER, onRead },
      }),
    );
    flushSync();

    expect(onRead).toHaveBeenCalledOnce();
    expect(onRead).toHaveBeenCalledWith(ADAPTER);
  });

  it("reads undefined without a provider instead of throwing", () => {
    const onRead = vi.fn();

    mounted.push(mount(StoryEditorAdapterProbe, { target: document.body, props: { onRead } }));
    flushSync();

    expect(onRead).toHaveBeenCalledWith(undefined);
  });

  it("finds the adapter in a captured context map for node views", () => {
    const contexts = new Map<unknown, unknown>([
      [Symbol.for("@reintersect/tiptap/story-editor-adapter"), ADAPTER],
    ]);

    expect(getStoryEditorAdapter(contexts)).toBe(ADAPTER);
    expect(getStoryEditorAdapter(new Map())).toBeUndefined();
  });
});
