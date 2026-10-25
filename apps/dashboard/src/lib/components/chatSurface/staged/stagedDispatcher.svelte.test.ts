import type { StagedDispatcher } from "./stagedDispatcher.svelte";
import type {
  StagedEntry,
  StagedEntryFile,
  StagedEvent,
  StagedEventsShape,
  StagedStoreShape,
} from "./types";
import { Effect, Option } from "effect";
import { flushSync } from "svelte";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createStagedDispatcher } from "./stagedDispatcher.svelte";
import { StagedHeld } from "./stagedHeld.svelte";
import { makeMemoryStagedStore, StagedStoreUnavailable } from "./stagedStore";

const world = vi.hoisted(() => ({
  store: { current: undefined as StagedStoreShape | undefined },
  uploads: [] as string[],
}));

const storeOf = () => {
  if (world.store.current === undefined) throw new Error("Expected a staged store");

  return world.store.current;
};

vi.mock("$lib/components/circleChat/composer/chatComposerAttachments.svelte", () => ({
  useChatUploadClient: () => ({
    upload: () => new Promise(() => undefined),
    videoUpload: {
      create: () => new Promise(() => undefined),
      complete: () => new Promise(() => undefined),
      onFailed: () => undefined,
    },
  }),
}));

vi.mock("$lib/components/circleChat/composer/fileDetails", async () => {
  const effect = await import("effect");

  return { readFileDetails: () => effect.Effect.succeed({ pages: 3, preview: null }) };
});

vi.mock("./stagedStore", async (importOriginal) => {
  const actual = await importOriginal<typeof import("./stagedStore")>();
  const effect = await import("effect");

  return { ...actual, indexedDbStagedStore: effect.Effect.sync(() => storeOf()) };
});

vi.mock("./stagedBridge", async (importOriginal) => {
  const actual = await importOriginal<typeof import("./stagedBridge")>();
  const { Effect: MockEffect, Layer, ManagedRuntime } = await import("effect");
  const { StagedApi } = await import("./stagedApi");
  const { StagedEvents } = await import("./stagedPipeline");

  const api = StagedApi.of({
    upload: ({ file }) =>
      MockEffect.sync(() => world.uploads.push(file.fileName)).pipe(
        MockEffect.andThen(MockEffect.never),
      ),
    publish: () => MockEffect.void,
    drop: () => MockEffect.void,
    markFailed: () => MockEffect.void,
  });

  return {
    ...actual,
    requestWorkerRun: () => MockEffect.succeed(false),
    registerStagedSync: MockEffect.void,
    stagedSyncSupported: MockEffect.succeed(false),
    openPageStagedEvents: (onEvent: (event: StagedEvent) => void) => ({
      events: StagedEvents.of({ publish: (event) => MockEffect.sync(() => onEvent(event)) }),
      close: () => undefined,
    }),
    makePageStagedRuntime: (events: StagedEventsShape) =>
      ManagedRuntime.make(
        Layer.mergeAll(Layer.succeed(StagedApi, api), Layer.succeed(StagedEvents, events)),
      ),
  };
});

const CIRCLE = { kind: "circle", teamId: "team-launch", postId: undefined } as const;

const DECK: StagedEntryFile = {
  localId: "local-deck",
  kind: "image",
  blob: new Blob(["png"], { type: "image/png" }),
  fileName: "deck.png",
  mimeType: "image/png",
  fileSize: 3,
};

const SHEET: StagedEntryFile = {
  localId: "local-sheet",
  kind: "image",
  blob: new Blob(["png"], { type: "image/png" }),
  fileName: "sheet.png",
  mimeType: "image/png",
  fileSize: 3,
};

const CLIP: StagedEntryFile = {
  localId: "local-clip",
  kind: "video",
  blob: new Blob(["mp4"], { type: "video/mp4" }),
  fileName: "clip.mp4",
  mimeType: "video/mp4",
  fileSize: 3,
};

const entry = (messageId: string, overrides: Partial<StagedEntry> = {}): StagedEntry => ({
  messageId,
  memberId: "member-sam",
  target: CIRCLE,
  composerKey: "circleChat:team-launch",
  body: { type: "doc", content: [] },
  replyToMessageId: undefined,
  memo: false,
  product: "web",
  sentAt: 1000,
  order: 1000,
  queue: messageId,
  conversationIds: undefined,
  files: [DECK],
  state: "pending",
  ...overrides,
});

const mountDispatcher = () => {
  const holder: { dispatcher?: StagedDispatcher; held?: StagedHeld } = {};
  const cleanup = $effect.root(() => {
    const held = new StagedHeld({ preload: () => () => undefined });

    holder.held = held;
    holder.dispatcher = createStagedDispatcher({
      held,
      sendRow: () => true,
      onEvent: () => undefined,
      onResumed: () => undefined,
      onExpired: () => undefined,
    });
  });

  flushSync();

  const { dispatcher, held } = holder;
  if (dispatcher === undefined || held === undefined) {
    throw new Error("Expected the staged dispatcher");
  }

  return { dispatcher, held, cleanup };
};

const sendOnPage = async (dispatcher: StagedDispatcher, staged: StagedEntry) => {
  dispatcher.fork(dispatcher.commit({ entry: staged, uploads: [] }));

  await vi.waitFor(() => expect(world.uploads).toContain(staged.files[0]?.fileName));
};

const leavePage = () => window.dispatchEvent(new Event("pagehide"));

const storeWithoutRoomFor = (messageId: string) => {
  const memory = makeMemoryStagedStore();

  world.store.current = {
    ...memory,
    put: (staged) =>
      staged.messageId === messageId
        ? Effect.fail(new StagedStoreUnavailable())
        : memory.put(staged),
  };
};

beforeEach(() => {
  world.store.current = makeMemoryStagedStore();
});

afterEach(() => {
  vi.unstubAllGlobals();
  world.uploads.length = 0;
});

describe("createStagedDispatcher hand-off on pagehide", () => {
  it("names every saved message the worker can finish and hands over the ones kept in memory", async () => {
    const postMessage = vi.fn();

    vi.stubGlobal("navigator", { serviceWorker: { controller: { postMessage } } });
    storeWithoutRoomFor("message-memory");

    const { dispatcher, held, cleanup } = mountDispatcher();

    await sendOnPage(dispatcher, entry("message-sending", { sentAt: 2000, order: 2000 }));
    await sendOnPage(
      dispatcher,
      entry("message-memory", { sentAt: 3000, order: 3000, files: [SHEET] }),
    );
    held.hold({ entry: entry("message-handed"), uploads: [], volatile: false, owner: "worker" });
    held.hold({
      entry: entry("message-failed", { state: "failed" }),
      uploads: [],
      volatile: false,
      owner: "page",
    });
    held.hold({
      entry: entry("message-video", { files: [CLIP] }),
      uploads: [],
      volatile: false,
      owner: "page",
    });

    expect(held.get("message-memory")?.volatile).toBe(true);
    expect(dispatcher.running).toBe(true);

    leavePage();

    expect(postMessage.mock.calls).toEqual([
      [{ type: "stagedAdopt", messageIds: ["message-handed", "message-sending"] }],
      [
        {
          type: "stagedHandOff",
          entries: [
            expect.objectContaining({
              messageId: "message-memory",
              files: [expect.objectContaining({ localId: "local-sheet", blob: SHEET.blob })],
            }),
          ],
        },
      ],
    ]);

    cleanup();
    leavePage();

    expect(postMessage).toHaveBeenCalledTimes(2);
  });

  it("posts nothing when it holds no message the worker could finish", () => {
    const postMessage = vi.fn();

    vi.stubGlobal("navigator", { serviceWorker: { controller: { postMessage } } });

    const { held, cleanup } = mountDispatcher();

    held.hold({
      entry: entry("message-video", { files: [CLIP] }),
      uploads: [],
      volatile: true,
      owner: "page",
    });
    held.hold({
      entry: entry("message-failed", { state: "failed" }),
      uploads: [],
      volatile: true,
      owner: "page",
    });
    leavePage();

    expect(postMessage).not.toHaveBeenCalled();
    cleanup();
  });

  it("lets the worker finish a message kept only in memory once the page closes", async () => {
    vi.stubGlobal("navigator", { serviceWorker: { controller: { postMessage: vi.fn() } } });
    storeWithoutRoomFor("message-memory");

    const { dispatcher, held, cleanup } = mountDispatcher();

    await sendOnPage(dispatcher, entry("message-memory"));

    expect(held.get("message-memory")?.volatile).toBe(true);
    expect(dispatcher.workerCanFinish()).toBe(true);

    held.hold({
      entry: entry("message-video", { files: [CLIP] }),
      uploads: [],
      volatile: false,
      owner: "page",
    });

    expect(dispatcher.workerCanFinish()).toBe(false);
    cleanup();
  });

  it("won't let the worker finish while a failed message lives only in this page", () => {
    vi.stubGlobal("navigator", { serviceWorker: { controller: { postMessage: vi.fn() } } });

    const { dispatcher, held, cleanup } = mountDispatcher();

    held.hold({
      entry: entry("message-saved-failed", { state: "failed", files: [{ ...DECK, failed: true }] }),
      uploads: [],
      volatile: false,
      owner: "page",
    });

    expect(dispatcher.workerCanFinish()).toBe(true);

    held.hold({
      entry: entry("message-memory-failed", {
        state: "failed",
        files: [{ ...SHEET, failed: true }],
      }),
      uploads: [],
      volatile: true,
      owner: "page",
    });

    expect(dispatcher.workerCanFinish()).toBe(false);
    cleanup();
  });

  it.each([
    {
      label: "no worker controls the page",
      messageId: "message-uncontrolled",
      navigator: { serviceWorker: { controller: null } },
    },
    {
      label: "the browser has no service worker",
      messageId: "message-workerless",
      navigator: {},
    },
  ])("keeps sending on the page when $label", async ({ messageId, navigator }) => {
    const errors: unknown[] = [];
    const onError = (event: ErrorEvent) => errors.push(event.error);

    vi.stubGlobal("navigator", navigator);
    window.addEventListener("error", onError);

    const { dispatcher, cleanup } = mountDispatcher();

    await sendOnPage(dispatcher, entry(messageId));
    leavePage();

    expect(errors).toEqual([]);
    expect(dispatcher.running).toBe(true);
    expect(Option.isSome(await Effect.runPromise(storeOf().get(messageId)))).toBe(true);
    window.removeEventListener("error", onError);
    cleanup();
  });
});

describe("createStagedDispatcher memory fallback", () => {
  it("saves a message kept in memory to IndexedDB on the next kick once a write succeeds", async () => {
    const memory = makeMemoryStagedStore();
    const refusals = { left: 2 };

    world.store.current = {
      ...memory,
      put: (staged) =>
        Effect.suspend(() => {
          if (refusals.left === 0) return memory.put(staged);

          refusals.left -= 1;

          return Effect.fail(new StagedStoreUnavailable());
        }),
    };

    const { dispatcher, held, cleanup } = mountDispatcher();

    dispatcher.fork(
      dispatcher.commit({ entry: entry("message-memory", { files: [CLIP] }), uploads: [] }),
    );

    await vi.waitFor(() => expect(refusals.left).toBe(0));
    await vi.waitFor(() => expect(dispatcher.running).toBe(false));

    expect(held.get("message-memory")?.volatile).toBe(true);
    expect(Option.isNone(await Effect.runPromise(storeOf().get("message-memory")))).toBe(true);

    dispatcher.kickAll();

    await vi.waitFor(() => expect(held.get("message-memory")?.volatile).toBe(false));
    expect(Option.isSome(await Effect.runPromise(storeOf().get("message-memory")))).toBe(true);
    cleanup();
  });
});
