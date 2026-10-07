import type { TranscriptPart } from "@reintersect/database/agentTranscript";
import type { StoredItemOutputLoader } from "./types";
import { ZERO_CONTEXT_KEY } from "@reintersect/zero-svelte";
import { QueryClient } from "@tanstack/svelte-query";
import { flushSync, mount, unmount } from "svelte";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  reducedDetailPart,
  STORED_OUTPUT_PARTS,
} from "$lib/components/agents/parts/storedOutputFixtures";
import ItemDetailHarness from "./ItemDetailHarness.test.svelte";
import { retainPart } from "./retainedParts.svelte";
import StoredItemOutputHarness from "./StoredItemOutputHarness.test.svelte";

const SESSION = { memberId: "member-1", orgId: "organization-1", userId: "user-1" };
const CONVERSATION_ID = "chat-1";
const COMPLETE = { type: "complete" };

const FULL_CONNECTOR = STORED_OUTPUT_PARTS.nativeConnector as unknown as TranscriptPart;
const REDUCED_CONNECTOR = reducedDetailPart(FULL_CONNECTOR);
const REDUCED_COMMAND = reducedDetailPart(STORED_OUTPUT_PARTS.harnessCommand);

interface HarnessOptions {
  conversationId: string;
  itemId: string;
  enabled: boolean;
}

interface MountOptions {
  load: StoredItemOutputLoader;
  getOptions: () => HarnessOptions;
  detailPart: TranscriptPart;
  queryClient?: QueryClient;
}

class FakeView {
  current = $state.raw<unknown>(undefined);
  details = $state.raw<unknown>(COMPLETE);
  destroy = vi.fn();
  updateTTL = vi.fn();
}

const mounted: Array<ReturnType<typeof mount>> = [];

const zeroWith = (detailPart: TranscriptPart, itemId: string) => {
  const view = new FakeView();

  view.current = { itemId, conversationId: CONVERSATION_ID, part: detailPart };

  return new Map<unknown, unknown>([
    [
      ZERO_CONTEXT_KEY,
      {
        clientID: "test",
        context: SESSION,
        current: {},
        destroyView: vi.fn(),
        materialize: vi.fn(() => view),
      },
    ],
  ]);
};

const mountHarness = ({
  load,
  getOptions,
  detailPart,
  queryClient = new QueryClient(),
}: MountOptions) => {
  const component = mount(StoredItemOutputHarness, {
    target: document.body,
    context: zeroWith(detailPart, getOptions().itemId),
    props: { getOptions, load, queryClient },
  });

  mounted.push(component);
  flushSync();

  return component;
};

const openOptions = (itemId: string) => {
  const options = $state<HarnessOptions>({
    conversationId: CONVERSATION_ID,
    itemId,
    enabled: true,
  });

  return options;
};

const pending = () => new Promise<unknown>(() => undefined);

afterEach(async () => {
  await Promise.all(mounted.splice(0).map((component) => unmount(component)));
  document.body.replaceChildren();
});

describe("a detail whose output is stored outside Zero", () => {
  it("renders the summary at once and fetches the full output only when the item opens", async () => {
    const load = vi.fn<StoredItemOutputLoader>(pending);
    const options = $state<HarnessOptions>({
      conversationId: CONVERSATION_ID,
      itemId: "connector-message:1",
      enabled: false,
    });
    const harness = mountHarness({
      load,
      getOptions: () => options,
      detailPart: REDUCED_CONNECTOR,
    });

    expect(harness.status()).toBe("idle");
    expect(load).not.toHaveBeenCalled();

    options.enabled = true;
    flushSync();

    await vi.waitFor(() => expect(load).toHaveBeenCalledTimes(1));
    expect(load).toHaveBeenCalledWith(
      { conversationId: CONVERSATION_ID, itemId: "connector-message:1" },
      expect.any(AbortSignal),
    );
    expect(harness.part()).toBeUndefined();
    expect(harness.status()).toBe("loading");
    expect(harness.stored()).toEqual({
      part: REDUCED_CONNECTOR,
      preview: undefined,
      status: "loading",
    });
  });

  it("swaps the full output in when it arrives", async () => {
    const load = vi.fn<StoredItemOutputLoader>(() =>
      Promise.resolve(STORED_OUTPUT_PARTS.nativeConnector.output),
    );
    const options = openOptions("connector-message:2");
    const harness = mountHarness({
      load,
      getOptions: () => options,
      detailPart: REDUCED_CONNECTOR,
    });

    await vi.waitFor(() => expect(harness.part()).toEqual(FULL_CONNECTOR));
    expect(harness.status()).toBe("ready");
    expect(harness.stored()).toBeUndefined();
  });

  it("fetches each item once for the session", async () => {
    const queryClient = new QueryClient();
    const load = vi.fn<StoredItemOutputLoader>(() =>
      Promise.resolve(STORED_OUTPUT_PARTS.nativeConnector.output),
    );
    const options = openOptions("connector-message:3");
    const harness = mountHarness({
      load,
      queryClient,
      getOptions: () => options,
      detailPart: REDUCED_CONNECTOR,
    });

    await vi.waitFor(() => expect(harness.part()).toEqual(FULL_CONNECTOR));

    options.enabled = false;
    flushSync();
    options.enabled = true;
    flushSync();

    await vi.waitFor(() => expect(harness.part()).toEqual(FULL_CONNECTOR));

    const reopened = openOptions("connector-message:3");
    const second = mountHarness({
      load,
      queryClient,
      getOptions: () => reopened,
      detailPart: REDUCED_CONNECTOR,
    });

    await vi.waitFor(() => expect(second.part()).toEqual(FULL_CONNECTOR));
    expect(load).toHaveBeenCalledTimes(1);
  });

  it("reports a failed fetch and loads the output on retry", async () => {
    const load = vi
      .fn<StoredItemOutputLoader>()
      .mockRejectedValueOnce(new Error("Output not found"))
      .mockResolvedValueOnce(STORED_OUTPUT_PARTS.nativeConnector.output);
    const options = openOptions("connector-message:4");
    const harness = mountHarness({
      load,
      getOptions: () => options,
      detailPart: REDUCED_CONNECTOR,
    });

    await vi.waitFor(() => expect(harness.status()).toBe("error"));
    expect(harness.part()).toBeUndefined();
    expect(harness.stored()?.status).toBe("error");

    harness.retry();
    flushSync();

    await vi.waitFor(() => expect(harness.part()).toEqual(FULL_CONNECTOR));
    expect(load).toHaveBeenCalledTimes(2);
    expect(harness.status()).toBe("ready");
  });

  it("carries a command's preview with its summary", async () => {
    const load = vi.fn<StoredItemOutputLoader>(pending);
    const options = openOptions("command-message:5");
    const harness = mountHarness({ load, getOptions: () => options, detailPart: REDUCED_COMMAND });

    await vi.waitFor(() => expect(load).toHaveBeenCalledTimes(1));
    expect(harness.stored()?.preview).toMatch(/^\{"stdout":"✓ src\/lib\/retry\.test\.ts/u);
  });

  it("never fetches an output that is already inline", () => {
    const load = vi.fn<StoredItemOutputLoader>(pending);
    const inline = STORED_OUTPUT_PARTS.harnessConnector as unknown as TranscriptPart;
    const options = openOptions("inline-message:6");
    const harness = mountHarness({ load, getOptions: () => options, detailPart: inline });

    expect(harness.part()).toBe(inline);
    expect(harness.status()).toBe("ready");
    expect(harness.stored()).toBeUndefined();
    expect(load).not.toHaveBeenCalled();
  });

  it("keeps a handed-over full part instead of fetching it again", () => {
    const load = vi.fn<StoredItemOutputLoader>(pending);
    const options = openOptions("handover-message:7");

    retainPart("handover-message:7", FULL_CONNECTOR);

    const harness = mountHarness({
      load,
      getOptions: () => options,
      detailPart: REDUCED_CONNECTOR,
    });

    expect(harness.part()).toBe(FULL_CONNECTOR);
    expect(harness.stored()).toBeUndefined();
    expect(load).not.toHaveBeenCalled();
  });
});

describe("a stored output outside any conversation", () => {
  it("shows the synced summary as ready instead of loading forever", () => {
    const options = openOptions("connector-message:1");
    const component = mount(ItemDetailHarness, {
      target: document.body,
      context: zeroWith(REDUCED_CONNECTOR, options.itemId),
      props: { getOptions: () => ({ ...options, active: false }) },
    });

    mounted.push(component);
    flushSync();

    expect(component.status()).toBe("ready");
    expect(component.part()).toBeUndefined();
    expect(component.stored()).toEqual({
      part: REDUCED_CONNECTOR,
      preview: undefined,
      status: undefined,
    });
  });
});
