import type { TranscriptPart } from "@reintersect/database/agentTranscript";
import type { ItemDetailScope } from "./types";
import { addContextToQuery, asQueryInternals } from "@reintersect/database/zero/internals";
import { ZERO_CONTEXT_KEY } from "@reintersect/zero-svelte";
import { flushSync, mount, unmount } from "svelte";
import { afterEach, describe, expect, it, vi } from "vitest";
import { INTENT_PREFETCH_TTL } from "$lib/prefetches/usePrefetchIntent.svelte";
import ChainItemDetailHarness from "./ChainItemDetailHarness.test.svelte";
import ItemDetailHarness from "./ItemDetailHarness.test.svelte";
import ItemDetailScopeHarness from "./ItemDetailScopeHarness.test.svelte";
import { retainPart } from "./retainedParts.svelte";

const SESSION = { memberId: "member-1", orgId: "organization-1", userId: "user-1" };
const CONVERSATION_ID = "chat-1";
const COMPLETE = { type: "complete" };
const UNKNOWN = { type: "unknown" };
const ERRORED = { type: "error", error: { type: "app", message: "The sync connection dropped" } };

type MaterializeCall = [
  query: unknown,
  refetch: () => void,
  options: unknown,
  args: unknown,
  queryName: string | undefined,
];

type AnyQuery = Parameters<typeof asQueryInternals>[0];
type AnyQueryRequest = Parameters<typeof addContextToQuery>[0];

interface HarnessOptions {
  conversationId: string;
  itemId: string;
  enabled: boolean;
  active: boolean;
  livePart?: TranscriptPart;
}

interface ChainHarnessOptions {
  partIndex: number;
  enabled: boolean;
  active: boolean;
}

class FakeView {
  current = $state.raw<unknown>(undefined);
  details = $state.raw<unknown>(UNKNOWN);
  destroy = vi.fn();
  updateTTL = vi.fn();
}

const textPart = (text: string) => ({ type: "text", text }) satisfies TranscriptPart;

const createZero = () => {
  const view = new FakeView();
  const materialize = vi.fn((..._call: MaterializeCall) => view);
  const destroyView = vi.fn();
  const preload = vi.fn((_request: unknown, _options: unknown) => ({
    cleanup: vi.fn(),
    complete: new Promise<void>(() => undefined),
  }));
  const zero = {
    clientID: "test",
    context: SESSION,
    current: { preload },
    destroyView,
    materialize,
  };

  return {
    view,
    materialize,
    destroyView,
    preload,
    context: new Map<unknown, unknown>([[ZERO_CONTEXT_KEY, zero]]),
  };
};

const identityOf = (query: unknown) => {
  const internals = asQueryInternals(query as AnyQuery);

  return { hash: internals.hash(), id: JSON.stringify(internals.customQueryID) };
};

const preloadedIdentity = (request: unknown) =>
  identityOf(addContextToQuery(request as AnyQueryRequest, SESSION));

const mounted: Array<ReturnType<typeof mount>> = [];

const mountHarness = (context: Map<unknown, unknown>, getOptions: () => HarnessOptions) => {
  const component = mount(ItemDetailHarness, {
    target: document.body,
    context,
    props: { getOptions },
  });
  mounted.push(component);
  flushSync();

  return component;
};

interface MountScopedHarnessOptions {
  context: Map<unknown, unknown>;
  getScope: () => ItemDetailScope;
  getOptions: () => ChainHarnessOptions;
}

const mountScopedHarness = ({ context, getScope, getOptions }: MountScopedHarnessOptions) => {
  const component = mount(ItemDetailScopeHarness, {
    target: document.body,
    context,
    props: { getScope, getOptions },
  });
  mounted.push(component);
  flushSync();

  return component;
};

afterEach(async () => {
  await Promise.all(mounted.splice(0).map((component) => unmount(component)));
  document.body.replaceChildren();
});

describe("useItemDetail", () => {
  it("renders the live part without querying Zero", () => {
    const zero = createZero();
    const options = $state<HarnessOptions>({
      conversationId: CONVERSATION_ID,
      itemId: "live-message:1",
      enabled: true,
      active: false,
      livePart: textPart("streaming"),
    });
    const harness = mountHarness(zero.context, () => options);

    expect(harness.part()).toEqual(textPart("streaming"));
    expect(harness.status()).toBe("ready");
    expect(zero.materialize).not.toHaveBeenCalled();
  });

  it("queries the detail only while it is enabled", () => {
    const zero = createZero();
    const options = $state<HarnessOptions>({
      conversationId: CONVERSATION_ID,
      itemId: "closed-message:2",
      enabled: false,
      active: false,
    });
    const harness = mountHarness(zero.context, () => options);

    expect(harness.part()).toBeUndefined();
    expect(harness.status()).toBe("idle");
    expect(zero.materialize).not.toHaveBeenCalled();

    options.enabled = true;
    flushSync();
    expect(zero.materialize).toHaveBeenCalledTimes(1);
    const [[, , materializeOptions, args]] = zero.materialize.mock.calls;
    expect(args).toEqual({ conversationId: CONVERSATION_ID, itemId: "closed-message:2" });
    expect(materializeOptions).toEqual({ ttl: "5m" });
    expect(harness.status()).toBe("loading");

    const persisted = textPart("persisted");
    zero.view.current = {
      itemId: "closed-message:2",
      conversationId: CONVERSATION_ID,
      part: persisted,
    };
    zero.view.details = COMPLETE;
    flushSync();
    expect(harness.part()).toBe(persisted);
    expect(harness.status()).toBe("ready");

    options.enabled = false;
    flushSync();
    expect(zero.destroyView).toHaveBeenCalledTimes(1);
    expect(harness.status()).toBe("idle");
    expect(zero.materialize).toHaveBeenCalledTimes(1);
  });

  it("reports a failed detail query", () => {
    const zero = createZero();
    const options = $state<HarnessOptions>({
      conversationId: CONVERSATION_ID,
      itemId: "failed-message:3",
      enabled: true,
      active: false,
    });
    const harness = mountHarness(zero.context, () => options);

    zero.view.details = ERRORED;
    flushSync();
    expect(harness.part()).toBeUndefined();
    expect(harness.status()).toBe("error");
  });

  it("keeps a handed-over item ready on its retained part while the Zero row loads", () => {
    const zero = createZero();
    const streamed = textPart("streamed");
    const options = $state<HarnessOptions>({
      conversationId: CONVERSATION_ID,
      itemId: "handover-message:4",
      enabled: true,
      active: false,
      livePart: streamed,
    });
    const harness = mountHarness(zero.context, () => options);

    retainPart("handover-message:4", streamed);
    options.livePart = undefined;
    flushSync();
    expect(harness.part()).toBe(streamed);
    expect(harness.status()).toBe("ready");
    expect(zero.materialize).toHaveBeenCalledTimes(1);

    const persisted = textPart("persisted");
    zero.view.current = {
      itemId: "handover-message:4",
      conversationId: CONVERSATION_ID,
      part: persisted,
    };
    zero.view.details = COMPLETE;
    flushSync();
    expect(harness.part()).toBe(persisted);
    expect(harness.status()).toBe("ready");
  });
});

describe("useItemDetailPrefetch", () => {
  it("preloads only while active and releases the preload on exit", () => {
    const zero = createZero();
    const options = $state<HarnessOptions>({
      conversationId: CONVERSATION_ID,
      itemId: "hover-message:5",
      enabled: false,
      active: false,
    });
    mountHarness(zero.context, () => options);

    expect(zero.preload).not.toHaveBeenCalled();

    options.active = true;
    flushSync();
    expect(zero.preload).toHaveBeenCalledTimes(1);
    const [[, preloadOptions]] = zero.preload.mock.calls;
    expect(preloadOptions).toEqual({ ttl: INTENT_PREFETCH_TTL });
    expect(zero.materialize).not.toHaveBeenCalled();

    options.active = false;
    flushSync();
    const [{ value: handle }] = zero.preload.mock.results;
    expect(handle?.cleanup).toHaveBeenCalledTimes(1);
  });

  it("warms the exact query the open detail materializes", () => {
    const zero = createZero();
    const options = $state<HarnessOptions>({
      conversationId: CONVERSATION_ID,
      itemId: "shared-message:6",
      enabled: true,
      active: true,
    });
    mountHarness(zero.context, () => options);

    const [[request]] = zero.preload.mock.calls;
    const [[query]] = zero.materialize.mock.calls;
    expect(preloadedIdentity(request)).toEqual(identityOf(query));
  });
});

describe("chain item detail scope", () => {
  it("stays idle without a provider and never touches Zero", () => {
    const options = $state<ChainHarnessOptions>({ partIndex: 7, enabled: true, active: true });
    const harness = mount(ChainItemDetailHarness, {
      target: document.body,
      props: { getOptions: () => options },
    });
    mounted.push(harness);
    flushSync();

    expect(harness.part()).toBeUndefined();
    expect(harness.status()).toBe("idle");
  });

  it("resolves the scoped item, skipping queries and prefetches while it is live", () => {
    const zero = createZero();
    const live = $state<{ part: TranscriptPart | undefined }>({ part: textPart("live") });
    const scope: ItemDetailScope = {
      conversationId: CONVERSATION_ID,
      messageId: "scoped-message",
      livePart: (partIndex) => (partIndex === 8 ? live.part : undefined),
    };
    const options = $state<ChainHarnessOptions>({ partIndex: 8, enabled: true, active: true });
    const harness = mountScopedHarness({
      context: zero.context,
      getScope: () => scope,
      getOptions: () => options,
    });

    expect(harness.part()).toEqual(textPart("live"));
    expect(harness.status()).toBe("ready");
    expect(zero.materialize).not.toHaveBeenCalled();
    expect(zero.preload).not.toHaveBeenCalled();

    live.part = undefined;
    flushSync();
    const [[query, , , args]] = zero.materialize.mock.calls;
    const [[request]] = zero.preload.mock.calls;
    expect(args).toEqual({ conversationId: CONVERSATION_ID, itemId: "scoped-message:8" });
    expect(preloadedIdentity(request)).toEqual(identityOf(query));
    expect(harness.status()).toBe("loading");
  });
});
