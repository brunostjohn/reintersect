import type { ZeroMutationServerOutcome } from "@reintersect/zero-svelte";
import type {
  ComposerRestore,
  StagedEntry,
  StagedEvent,
  StagedEventsShape,
  StagedMarkFailedRequest,
  StagedPublishRequest,
  StagedSend,
  StagedStoreShape,
  StagedTarget,
} from "./types";
import { m } from "@reintersect/copy/messages";
import { STAGED_MESSAGE_SWEEP_AGE } from "@reintersect/database/browser";
import { Deferred, Duration, Effect, Fiber, Option } from "effect";
import { flushSync } from "svelte";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ChatUpload } from "$lib/components/circleChat/composer/chatUpload.svelte";
import { withStagedLock } from "./stagedLocks";
import { STAGED_QUEUE_WINDOW } from "./stagedQueue";
import { makeMemoryStagedStore, StagedStoreUnavailable } from "./stagedStore";
import { createStagedUploader, type StagedUploader } from "./stagedUploader.svelte";

interface MutationDefinition {
  readonly mutator: string;
  readonly onError?: (failure: unknown, args: Record<string, unknown>) => void;
  readonly onServerFailure?: (failure: unknown, args: Record<string, unknown>) => void;
  readonly onServerSettled?: (
    outcome: ZeroMutationServerOutcome,
    args: Record<string, unknown>,
  ) => void;
}

interface ToastOptions {
  readonly id?: string;
  readonly action: { readonly onClick: () => void };
  readonly onDismiss?: () => void;
  readonly onAutoClose?: () => void;
}

interface PageUpload {
  readonly name: string;
  readonly succeed: (id: string) => void;
  readonly refuse: () => void;
  readonly progress: (progress: number) => void;
}

const world = vi.hoisted(() => ({
  definitions: new Map<string, MutationDefinition>(),
  calls: [] as Array<{ readonly mutator: string; readonly args: Record<string, unknown> }>,
  toasts: [] as Array<{ readonly message: string; readonly options?: ToastOptions }>,
  dismissed: [] as Array<string | number | undefined>,
  preloads: [] as Array<{ readonly query: string; released: boolean }>,
  workerAccepts: false,
  workerRuns: [] as string[],
  listener: { current: undefined as ((event: StagedEvent) => void) | undefined },
  pageUploads: [] as PageUpload[],
  publishes: [] as StagedPublishRequest[],
  refusePublish: false,
  drops: [] as string[],
  marks: [] as StagedMarkFailedRequest[],
  refuseMark: false,
  store: { current: undefined as StagedStoreShape | undefined },
}));

const storeOf = () => {
  if (world.store.current === undefined) throw new Error("Expected a staged store");

  return world.store.current;
};

vi.mock("@reintersect/zero", () => {
  const query = (name: string) => (args: Record<string, unknown>) =>
    `${name}:${JSON.stringify(args)}`;

  return {
    queries: {
      circleChat: { stagedMessages: query("circleChat.stagedMessages") },
      people: { stagedMessages: query("people.stagedMessages") },
    },
    mutators: {
      circleChat: { send: "circleChat.send", dropStaged: "circleChat.dropStaged" },
      message: { create: "message.create", dropStaged: "message.dropStaged" },
    },
  };
});

vi.mock("@reintersect/zero-svelte", () => ({
  useZero: () => ({
    current: {
      preload: (query: string) => {
        const held = { query, released: false };

        world.preloads.push(held);

        return {
          cleanup: () => {
            held.released = true;
          },
        };
      },
    },
  }),
}));

vi.mock("$lib/components/zero", () => ({
  useZeroMutation: (options: () => MutationDefinition) => {
    const definition = options();

    world.definitions.set(definition.mutator, definition);

    return {
      mutate: (args: Record<string, unknown>) => {
        world.calls.push({ mutator: definition.mutator, args });
        return Promise.resolve();
      },
    };
  },
}));

vi.mock("$lib/components/authGuard/context", () => ({
  useAuthContext: () => ({ memberId: "member-sam", orgId: "workspace-launch" }),
}));

vi.mock("$lib/product", () => ({ getProduct: () => "web" }));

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

vi.mock("./stagedBridge", async () => {
  const { Effect: MockEffect, Layer, ManagedRuntime } = await import("effect");
  const { StagedApi, StagedRequestRejected } = await import("./stagedApi");
  const { StagedEvents } = await import("./stagedPipeline");

  const api = StagedApi.of({
    upload: ({ file, onProgress }) =>
      MockEffect.async<string, InstanceType<typeof StagedRequestRejected>>((resume) => {
        world.pageUploads.push({
          name: file.fileName,
          succeed: (id) => resume(MockEffect.succeed(id)),
          refuse: () => resume(MockEffect.fail(new StagedRequestRejected({ status: 413 }))),
          progress: (progress) => MockEffect.runSync(onProgress(progress)),
        });
      }),
    publish: (request) =>
      MockEffect.sync(() => {
        world.publishes.push(request);
      }).pipe(
        MockEffect.andThen(
          world.refusePublish
            ? MockEffect.fail(new StagedRequestRejected({ status: 409 }))
            : MockEffect.void,
        ),
      ),
    drop: ({ messageId }) =>
      MockEffect.sync(() => {
        world.drops.push(messageId);
      }),
    markFailed: (request) =>
      MockEffect.sync(() => {
        world.marks.push(request);
      }).pipe(
        MockEffect.andThen(
          world.refuseMark
            ? MockEffect.fail(new StagedRequestRejected({ status: 500 }))
            : MockEffect.void,
        ),
      ),
  });

  return {
    hasWorkerController: () => true,
    requestWorkerRun: (messageId: string) =>
      MockEffect.sync(() => {
        if (world.workerAccepts) world.workerRuns.push(messageId);

        return world.workerAccepts;
      }),
    registerStagedSync: MockEffect.void,
    stagedSyncSupported: MockEffect.succeed(false),
    openPageStagedEvents: (onEvent: (event: StagedEvent) => void) => {
      world.listener.current = onEvent;

      return {
        events: StagedEvents.of({ publish: (event) => MockEffect.sync(() => onEvent(event)) }),
        close: () => {
          world.listener.current = undefined;
        },
      };
    },
    makePageStagedRuntime: (events: StagedEventsShape) =>
      ManagedRuntime.make(
        Layer.mergeAll(Layer.succeed(StagedApi, api), Layer.succeed(StagedEvents, events)),
      ),
  };
});

vi.mock("svelte-sonner", () => ({
  toast: {
    error: (message: string, options?: ToastOptions) => world.toasts.push({ message, options }),
    dismiss: (id?: string | number) => world.dismissed.push(id),
  },
}));

const CIRCLE: StagedTarget = { kind: "circle", teamId: "team-launch", postId: undefined };

const SWEEP_AGE_MS = Duration.toMillis(STAGED_MESSAGE_SWEEP_AGE);

const QUEUE_WINDOW_MS = Duration.toMillis(STAGED_QUEUE_WINDOW);

const DIRECT: StagedTarget = { kind: "direct", toMemberId: "member-kai" };

const paragraph = (text: string) => ({ type: "paragraph", content: [{ type: "text", text }] });

const TYPED = { type: "doc", content: [paragraph("Deck")] };

const imageUpload = (name: string) =>
  new ChatUpload({
    localId: `local-${name}`,
    kind: "image",
    file: new File(["png"], name, { type: "image/png" }),
    fileName: name,
    mimeType: "image/png",
    fileSize: 3,
  });

const stagedSend = (overrides: Partial<StagedSend> = {}): StagedSend => ({
  id: "message-1",
  target: CIRCLE,
  composerKey: "circleChat:team-launch",
  body: TYPED,
  replyToMessageId: undefined,
  uploads: [imageUpload("deck.png"), imageUpload("chart.png")],
  memo: false,
  ...overrides,
});

const SHEET: StagedEntry["files"][number] = {
  localId: "local-sheet",
  kind: "image",
  blob: new Blob(["png"], { type: "image/png" }),
  fileName: "sheet.png",
  mimeType: "image/png",
  fileSize: 3,
};

const storedEntry = (overrides: Partial<StagedEntry> = {}): StagedEntry => ({
  messageId: "message-stored",
  memberId: "member-sam",
  target: CIRCLE,
  composerKey: "circleChat:team-launch",
  body: TYPED,
  replyToMessageId: undefined,
  memo: false,
  product: "web",
  sentAt: Date.now() - 60_000,
  order: Date.now() - 60_000,
  queue: overrides.messageId ?? "message-stored",
  conversationIds: undefined,
  files: [SHEET],
  state: "pending",
  ...overrides,
});

const callsTo = (mutator: string) =>
  world.calls.filter((call) => call.mutator === mutator).map(({ args }) => args);

const stored = (messageId: string) => Effect.runPromise(storeOf().get(messageId));

const seed = (entries: ReadonlyArray<StagedEntry>) =>
  Effect.runPromise(Effect.forEach(entries, (entry) => storeOf().put(entry), { discard: true }));

const uploadOf = async (name: string) => {
  await vi.waitFor(() =>
    expect(world.pageUploads.some((candidate) => candidate.name === name)).toBe(true),
  );

  const upload = world.pageUploads.findLast((candidate) => candidate.name === name);
  if (upload === undefined) throw new Error(`Expected an upload for ${name}`);

  return upload;
};

const mountUploader = () => {
  const holder: { uploader?: ReturnType<typeof createStagedUploader> } = {};
  const cleanup = $effect.root(() => {
    holder.uploader = createStagedUploader();
  });

  flushSync();

  const { uploader } = holder;
  if (uploader === undefined) throw new Error("Expected the staged uploader");

  return { uploader, cleanup };
};

const fakeComposer = () => {
  const restored: ComposerRestore[] = [];

  return {
    restored,
    composer: {
      isBlank: () => true,
      restore: (restore: ComposerRestore) => restored.push(restore),
    },
  };
};

const sendTo = (mutator: string, id: string) => callsTo(mutator).find((args) => args.id === id);

const statesOf = (uploader: StagedUploader, messageIds: ReadonlyArray<string>) => [
  ...uploader.rowStates(messageIds.map((messageId) => ({ messageId, uploads: [] }))).entries(),
];

const failHead = async (uploader: StagedUploader) => {
  uploader.stage(stagedSend({ uploads: [imageUpload("deck.png")] }));
  const deck = await uploadOf("deck.png");

  uploader.stage(stagedSend({ id: "message-2", uploads: [] }));
  uploader.stage(stagedSend({ id: "message-3", uploads: [] }));
  await vi.waitFor(async () => expect(Option.isSome(await stored("message-3"))).toBe(true));
  deck.refuse();
  await vi.waitFor(() => expect(world.toasts).toHaveLength(1));
};

beforeEach(() => {
  world.store.current = makeMemoryStagedStore();
  Object.assign(URL, {
    createObjectURL: vi.fn(() => "blob:staged-preview"),
    revokeObjectURL: vi.fn(),
  });
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  world.definitions.clear();
  world.calls.length = 0;
  world.toasts.length = 0;
  world.dismissed.length = 0;
  world.refusePublish = false;
  world.preloads.length = 0;
  world.workerAccepts = false;
  world.workerRuns.length = 0;
  world.pageUploads.length = 0;
  world.publishes.length = 0;
  world.drops.length = 0;
  world.marks.length = 0;
  world.refuseMark = false;
});

describe("createStagedUploader persistence", () => {
  it("saves the text, the files, the destination and the queue order at send", async () => {
    const { uploader, cleanup } = mountUploader();

    uploader.stage(stagedSend());

    await vi.waitFor(async () => expect(Option.isSome(await stored("message-1"))).toBe(true));

    const entry = Option.getOrThrow(await stored("message-1"));
    const deviceId = await Effect.runPromise(storeOf().deviceId);

    expect(entry).toMatchObject({
      messageId: "message-1",
      memberId: "member-sam",
      target: CIRCLE,
      composerKey: "circleChat:team-launch",
      body: TYPED,
      memo: false,
      product: "web",
      queue: "message-1",
      state: "pending",
    });
    expect(entry.files.map(({ fileName, blob }) => [fileName, blob instanceof Blob])).toEqual([
      ["deck.png", true],
      ["chart.png", true],
    ]);
    expect(sendTo("circleChat.send", "message-1")).toMatchObject({
      teamId: "team-launch",
      content: TYPED,
      uploadStaged: true,
      stagedUploads: [
        { localId: "local-deck.png", kind: "image", fileName: "deck.png", size: 3, deviceId },
        { localId: "local-chart.png", kind: "image", fileName: "chart.png", size: 3, deviceId },
      ],
    });
    expect(sendTo("circleChat.send", "message-1")).not.toHaveProperty("queuedBehind");
    expect(uploader.holds("message-1")).toBe(true);
    cleanup();
  });

  it("records on the entry that the server confirmed the staged send, and nothing on a failure", async () => {
    const { uploader, cleanup } = mountUploader();

    uploader.stage(stagedSend({ uploads: [imageUpload("deck.png")] }));
    uploader.stage(
      stagedSend({
        id: "message-2",
        target: DIRECT,
        composerKey: "dm:member-kai",
        uploads: [imageUpload("chart.png")],
      }),
    );
    await vi.waitFor(async () => expect(Option.isSome(await stored("message-2"))).toBe(true));

    world.definitions
      .get("message.create")
      ?.onServerSettled?.(
        { type: "failure", failure: { error: "refused", phase: "server" } },
        sendTo("message.create", "message-2") ?? {},
      );
    world.definitions
      .get("circleChat.send")
      ?.onServerSettled?.({ type: "success" }, sendTo("circleChat.send", "message-1") ?? {});

    await vi.waitFor(async () =>
      expect(Option.getOrUndefined(await stored("message-1"))?.confirmedAt).toEqual(
        expect.any(Number),
      ),
    );
    expect(Option.getOrUndefined(await stored("message-2"))?.confirmedAt).toBeUndefined();
    cleanup();
  });

  it("saves a voice memo's recording and mints the DM ids once for the publish", async () => {
    const { uploader, cleanup } = mountUploader();
    const memo = new ChatUpload({
      localId: "local-memo",
      kind: "voice",
      file: new File(["webm"], "Voice memo.webm", { type: "audio/webm" }),
      fileName: "Voice memo.webm",
      mimeType: "audio/webm",
      fileSize: 4,
      voice: { durationMs: 38_000, peaks: [0.2, 0.7], mimeType: "audio/webm" },
    });

    uploader.stage(
      stagedSend({
        target: DIRECT,
        composerKey: "message:member-kai",
        body: { type: "doc", content: [] },
        uploads: [memo],
        memo: true,
      }),
    );

    const upload = await uploadOf("Voice memo.webm");
    const entry = Option.getOrThrow(await stored("message-1"));

    expect(entry.files[0]?.voice).toEqual({
      durationMs: 38_000,
      peaks: [0.2, 0.7],
      mimeType: "audio/webm",
    });
    expect(entry.conversationIds).toEqual({
      conversationId: expect.any(String),
      reverseConversationId: expect.any(String),
    });

    upload.succeed("upload-memo");

    await vi.waitFor(() => expect(world.publishes).toHaveLength(1));
    expect(world.publishes[0]).toMatchObject({
      kind: "direct",
      conversationIds: entry.conversationIds,
      content: { content: [expect.objectContaining({ type: "voiceMemo" })] },
    });
    cleanup();
  });

  it("keeps a message in memory and uploads it on the page when storage is unavailable", async () => {
    const memory = makeMemoryStagedStore();

    world.store.current = {
      ...memory,
      put: () => Effect.fail(new StagedStoreUnavailable()),
    };

    const { uploader, cleanup } = mountUploader();

    uploader.stage(stagedSend({ uploads: [imageUpload("deck.png")] }));
    (await uploadOf("deck.png")).succeed("upload-deck");

    await vi.waitFor(() =>
      expect(world.publishes.map(({ messageId }) => messageId)).toEqual(["message-1"]),
    );
    expect(Option.isNone(await stored("message-1"))).toBe(true);
    cleanup();
  });

  it("asks once, at the first staged send, for storage the browser won't clear", async () => {
    const persisted = vi.fn(() => Promise.resolve(false));
    const persist = vi.fn(() => Promise.resolve(true));

    vi.stubGlobal("navigator", { userAgentData: { brands: [] }, storage: { persisted, persist } });

    const { uploader, cleanup } = mountUploader();

    uploader.stage(stagedSend({ uploads: [imageUpload("deck.png")] }));
    await vi.waitFor(() => expect(persist).toHaveBeenCalledOnce());
    uploader.stage(stagedSend({ id: "message-2", uploads: [imageUpload("chart.png")] }));
    await uploadOf("chart.png");

    expect(persisted).toHaveBeenCalledOnce();
    expect(persist).toHaveBeenCalledOnce();
    cleanup();
  });
});

interface ComposerUpload {
  readonly upload: ChatUpload;
  readonly land: (id: string) => void;
  readonly aborted: () => boolean;
}

const startedUpload = (name: string): ComposerUpload => {
  const upload = imageUpload(name);
  const landing: { land: (id: string) => void; signal: AbortSignal | undefined } = {
    land: () => undefined,
    signal: undefined,
  };

  upload.start({
    upload: ({ abortSignal }) =>
      new Promise((resolve) => {
        landing.signal = abortSignal;
        landing.land = (id) => resolve({ id });
      }),
    videoUpload: {
      create: () => new Promise(() => undefined),
      complete: () => new Promise(() => undefined),
      onFailed: () => undefined,
    },
  });

  return {
    upload,
    land: (id) => landing.land(id),
    aborted: () => landing.signal?.aborted === true,
  };
};

describe("createStagedUploader page first", () => {
  it("keeps an upload the composer already started and publishes it when it lands", async () => {
    const { uploader, cleanup } = mountUploader();
    const deck = startedUpload("deck.png");

    expect(deck.upload.status).toBe("uploading");

    uploader.stage(stagedSend({ uploads: [deck.upload] }));

    await vi.waitFor(async () => expect(Option.isSome(await stored("message-1"))).toBe(true));
    await vi.waitFor(() => expect(uploader.uploading).toBe(true));
    expect(world.pageUploads).toEqual([]);
    expect(deck.aborted()).toBe(false);
    expect(uploader.attachmentFor("message-1", "local-deck.png")).toMatchObject({
      status: "uploading",
    });

    deck.land("upload-deck-live");

    await vi.waitFor(() => expect(world.publishes).toHaveLength(1));
    expect(world.publishes[0]?.content).toEqual({
      type: "doc",
      content: [
        ...TYPED.content,
        expect.objectContaining({ attrs: expect.objectContaining({ id: "upload-deck-live" }) }),
      ],
    });
    expect(world.pageUploads).toEqual([]);
    expect(deck.aborted()).toBe(false);
    cleanup();
  });

  it("runs the message on the page that sent it even when a service worker answers", async () => {
    world.workerAccepts = true;

    const { uploader, cleanup } = mountUploader();

    uploader.stage(stagedSend());

    const chart = await uploadOf("chart.png");
    const deck = await uploadOf("deck.png");

    expect(world.workerRuns).toEqual([]);
    expect(uploader.uploading).toBe(true);

    chart.succeed("upload-chart");
    deck.succeed("upload-deck");

    await vi.waitFor(() => expect(world.publishes).toHaveLength(1));
    expect(world.publishes[0]?.content).toEqual({
      type: "doc",
      content: [
        ...TYPED.content,
        expect.objectContaining({ attrs: expect.objectContaining({ id: "upload-deck" }) }),
        expect.objectContaining({ attrs: expect.objectContaining({ id: "upload-chart" }) }),
      ],
    });
    await vi.waitFor(() => expect(uploader.holds("message-1")).toBe(false));
    expect(uploader.isHandingOff("message-1")).toBe(true);
    await vi.waitFor(() => expect(uploader.uploading).toBe(false));
    expect(world.preloads.every(({ released }) => released)).toBe(true);
    expect(world.workerRuns).toEqual([]);
    cleanup();
  });

  it("shows the page upload's progress on its tile", async () => {
    const { uploader, cleanup } = mountUploader();

    uploader.stage(stagedSend({ uploads: [imageUpload("deck.png")] }));

    const deck = await uploadOf("deck.png");

    expect(uploader.attachmentFor("message-1", "local-deck.png")?.progress).toBeNull();

    deck.progress(55);

    expect(uploader.attachmentFor("message-1", "local-deck.png")).toMatchObject({
      status: "uploading",
      progress: 55,
    });
    cleanup();
  });

  it("shows the service worker's progress for a message it runs", async () => {
    world.workerAccepts = true;
    await seed([storedEntry()]);

    const { uploader, cleanup } = mountUploader();

    uploader.resume();

    await vi.waitFor(() => expect(world.workerRuns).toEqual(["message-stored"]));

    world.listener.current?.({
      kind: "progress",
      messageId: "message-stored",
      localId: "local-sheet",
      progress: 30,
    });

    expect(uploader.attachmentFor("message-stored", "local-sheet")?.progress).toBe(30);
    expect(world.pageUploads).toEqual([]);
    cleanup();
  });

  it("keeps the worker's progress that lands before the page resumes the message", async () => {
    world.workerAccepts = true;
    await seed([storedEntry()]);

    const { uploader, cleanup } = mountUploader();

    world.listener.current?.({
      kind: "progress",
      messageId: "message-stored",
      localId: "local-sheet",
      progress: 100,
    });

    expect(uploader.attachmentFor("message-stored", "local-sheet")).toEqual({
      status: "uploading",
      progress: 100,
    });

    uploader.resume();

    await vi.waitFor(() => expect(world.workerRuns).toEqual(["message-stored"]));
    expect(uploader.attachmentFor("message-stored", "local-sheet")).toMatchObject({
      status: "uploading",
      progress: 100,
    });
    cleanup();
  });

  it("refuses Delete once publish starts", async () => {
    const { uploader, cleanup } = mountUploader();

    uploader.stage(stagedSend());
    await uploadOf("deck.png");
    world.listener.current?.({ kind: "publishing", messageId: "message-1" });

    expect(uploader.rowStates([{ messageId: "message-1", uploads: [] }]).get("message-1")).toBe(
      "publishing",
    );

    uploader.discard({ messageId: "message-1", kind: "circle" });

    expect(callsTo("circleChat.dropStaged")).toEqual([]);

    world.listener.current?.({ kind: "published", messageId: "message-1" });

    expect(uploader.holds("message-1")).toBe(false);
    expect(uploader.isHandingOff("message-1")).toBe(true);
    cleanup();
  });
});

describe("createStagedUploader resume", () => {
  it("resumes the signed-in member's unfinished messages on start", async () => {
    await seed([
      storedEntry(),
      storedEntry({ messageId: "message-theirs", memberId: "member-kai" }),
    ]);

    const { uploader, cleanup } = mountUploader();

    uploader.resume();
    (await uploadOf("sheet.png")).succeed("upload-sheet");

    await vi.waitFor(() =>
      expect(world.publishes.map(({ messageId }) => messageId)).toEqual(["message-stored"]),
    );
    expect(world.pageUploads).toHaveLength(1);
    expect(Option.isSome(await stored("message-theirs"))).toBe(true);
    cleanup();
  });

  it("brings back a failure left from an earlier visit as a failed row, without a toast", async () => {
    await seed([storedEntry({ state: "failed", files: [{ ...SHEET, failed: true }] })]);

    const { uploader, cleanup } = mountUploader();

    uploader.resume();

    await vi.waitFor(() =>
      expect(statesOf(uploader, ["message-stored"])).toEqual([["message-stored", "failed"]]),
    );
    await new Promise((resolve) => setTimeout(resolve, 0));

    expect(world.toasts).toEqual([]);

    uploader.retry("message-stored");

    (await uploadOf("sheet.png")).succeed("upload-sheet");

    await vi.waitFor(() =>
      expect(world.publishes.map(({ messageId }) => messageId)).toEqual(["message-stored"]),
    );
    cleanup();
  });
});

describe("createStagedUploader queue", () => {
  it("queues a message sent behind your pending upload and publishes it right after", async () => {
    const { uploader, cleanup } = mountUploader();

    uploader.stage(stagedSend({ uploads: [imageUpload("deck.png")] }));
    const deck = await uploadOf("deck.png");

    expect(uploader.queues(CIRCLE)).toBe(true);

    uploader.stage(stagedSend({ id: "message-2", uploads: [] }));

    await vi.waitFor(() =>
      expect(sendTo("circleChat.send", "message-2")).toMatchObject({
        uploadStaged: true,
        stagedUploads: [],
        queuedBehind: "message-1",
      }),
    );
    await vi.waitFor(async () =>
      expect(Option.map(await stored("message-2"), ({ queue }) => queue)).toEqual(
        Option.some("message-1"),
      ),
    );
    expect(uploader.rowStates([{ messageId: "message-2", uploads: [] }]).get("message-2")).toBe(
      "queued",
    );

    deck.succeed("upload-deck");

    await vi.waitFor(() =>
      expect(world.publishes.map(({ messageId }) => messageId)).toEqual(["message-1", "message-2"]),
    );
    cleanup();
  });

  it("posts normally once 20 seconds have passed", async () => {
    const start = Date.now();
    const { uploader, cleanup } = mountUploader();

    uploader.stage(stagedSend({ uploads: [imageUpload("deck.png")] }));
    await uploadOf("deck.png");
    vi.spyOn(Date, "now").mockReturnValue(start + QUEUE_WINDOW_MS + 1);

    expect(uploader.queues(CIRCLE)).toBe(false);

    uploader.stage(stagedSend({ id: "message-2", uploads: [] }));

    await vi.waitFor(() => expect(sendTo("circleChat.send", "message-2")).toBeDefined());
    expect(sendTo("circleChat.send", "message-2")).not.toHaveProperty("uploadStaged");
    expect(uploader.holds("message-2")).toBe(false);
    cleanup();
  });

  it("re-sends a queued message normally when its head published first", async () => {
    world.workerAccepts = true;

    const { uploader, cleanup } = mountUploader();

    uploader.stage(stagedSend({ uploads: [imageUpload("deck.png")] }));
    uploader.stage(stagedSend({ id: "message-2", uploads: [] }));

    await vi.waitFor(() => expect(sendTo("circleChat.send", "message-2")).toBeDefined());

    world.definitions.get("circleChat.send")?.onServerFailure?.(
      {
        phase: "server",
        error: {
          type: "app",
          details: {
            _tag: "InvalidArgumentException",
            argumentName: "queuedBehind",
            message: "A queued message waits behind one of your own messages",
          },
        },
      },
      { id: "message-2" },
    );

    const resent = callsTo("circleChat.send").at(-1);

    expect(resent).toMatchObject({ content: TYPED });
    expect(resent?.id).not.toBe("message-2");
    expect(resent).not.toHaveProperty("uploadStaged");
    expect(world.toasts).toEqual([]);
    expect(uploader.holds("message-2")).toBe(false);
    await vi.waitFor(async () => expect(Option.isNone(await stored("message-2"))).toBe(true));
    cleanup();
  });

  it("queues a new message behind a failed head within 20 seconds and posts normally after", async () => {
    const { uploader, cleanup } = mountUploader();

    uploader.stage(stagedSend({ uploads: [imageUpload("deck.png")] }));
    (await uploadOf("deck.png")).refuse();

    await vi.waitFor(() =>
      expect(statesOf(uploader, ["message-1"])).toEqual([["message-1", "failed"]]),
    );
    expect(uploader.queues(CIRCLE)).toBe(true);

    uploader.stage(stagedSend({ id: "message-2", uploads: [] }));

    const lastSent = Date.now();

    await vi.waitFor(() =>
      expect(sendTo("circleChat.send", "message-2")).toMatchObject({
        uploadStaged: true,
        stagedUploads: [],
        queuedBehind: "message-1",
      }),
    );
    await vi.waitFor(async () =>
      expect(Option.map(await stored("message-2"), ({ queue }) => queue)).toEqual(
        Option.some("message-1"),
      ),
    );
    expect(statesOf(uploader, ["message-1", "message-2"])).toEqual([
      ["message-1", "failed"],
      ["message-2", "queued"],
    ]);

    vi.spyOn(Date, "now").mockReturnValue(lastSent + QUEUE_WINDOW_MS + 1);

    expect(uploader.queues(CIRCLE)).toBe(false);

    uploader.stage(stagedSend({ id: "message-3", uploads: [] }));

    await vi.waitFor(() => expect(sendTo("circleChat.send", "message-3")).toBeDefined());
    expect(sendTo("circleChat.send", "message-3")).not.toHaveProperty("uploadStaged");
    expect(world.publishes).toEqual([]);
    cleanup();
  });

  it("queues a new message behind the messages still waiting on a failed head", async () => {
    const { uploader, cleanup } = mountUploader();

    await failHead(uploader);
    uploader.stage(stagedSend({ id: "message-4", uploads: [] }));

    await vi.waitFor(() =>
      expect(sendTo("circleChat.send", "message-4")).toMatchObject({ queuedBehind: "message-2" }),
    );

    uploader.discard({ messageId: "message-1", kind: "circle" });

    await vi.waitFor(() =>
      expect(world.publishes.map(({ messageId }) => messageId)).toEqual([
        "message-2",
        "message-3",
        "message-4",
      ]),
    );
    cleanup();
  });
});

describe("createStagedUploader failures", () => {
  it("fails fast: the first refused upload stops the others and toasts at once", async () => {
    const { uploader, cleanup } = mountUploader();

    uploader.stage(stagedSend());
    await uploadOf("chart.png");
    (await uploadOf("deck.png")).refuse();

    await vi.waitFor(() =>
      expect(world.toasts.map(({ message }) => message)).toEqual([
        m.circle_chat_composer_upload_failed_one({ fileName: "deck.png" }),
      ]),
    );
    expect(world.drops).toEqual([]);
    expect(world.publishes).toEqual([]);
    expect(statesOf(uploader, ["message-1"])).toEqual([["message-1", "failed"]]);
    cleanup();
  });

  it("keeps the row failed and the queue waiting after the toast closes", async () => {
    const { uploader, cleanup } = mountUploader();
    const { composer, restored } = fakeComposer();

    uploader.registerComposer("circleChat:team-launch", composer);
    await failHead(uploader);

    const [notice] = world.toasts;

    expect(notice?.options).toMatchObject({ id: "staged-failure:message-1" });
    expect(notice?.options?.onDismiss).toBeUndefined();
    expect(notice?.options?.onAutoClose).toBeUndefined();

    notice?.options?.onDismiss?.();
    notice?.options?.onAutoClose?.();
    await new Promise((resolve) => setTimeout(resolve, 0));

    expect(statesOf(uploader, ["message-1", "message-2", "message-3"])).toEqual([
      ["message-1", "failed"],
      ["message-2", "queued"],
      ["message-3", "queued"],
    ]);
    expect(Option.map(await stored("message-1"), ({ state }) => state)).toEqual(
      Option.some("failed"),
    );
    expect(restored).toEqual([]);
    expect(world.publishes).toEqual([]);
    expect(world.drops).toEqual([]);
    cleanup();
  });

  it("re-runs the same message on Try again and publishes the queue right after it", async () => {
    const { uploader, cleanup } = mountUploader();

    await failHead(uploader);
    world.toasts[0]?.options?.action.onClick();

    await vi.waitFor(() => expect(world.pageUploads).toHaveLength(2));
    expect(callsTo("circleChat.send").map(({ id }) => id)).toEqual([
      "message-1",
      "message-2",
      "message-3",
    ]);
    expect(world.dismissed).toEqual(["staged-failure:message-1"]);
    expect(statesOf(uploader, ["message-1", "message-2"])).toEqual([
      ["message-1", "uploading"],
      ["message-2", "queued"],
    ]);
    expect(world.publishes).toEqual([]);

    world.pageUploads.at(-1)?.succeed("upload-deck-again");

    await vi.waitFor(() =>
      expect(world.publishes.map(({ messageId }) => messageId)).toEqual([
        "message-1",
        "message-2",
        "message-3",
      ]),
    );
    expect(world.publishes[0]?.content).toEqual({
      type: "doc",
      content: [
        ...TYPED.content,
        expect.objectContaining({ attrs: expect.objectContaining({ id: "upload-deck-again" }) }),
      ],
    });
    cleanup();
  });

  it("re-runs a failed row from its Retry once, even when the toast's Try again follows", async () => {
    const { uploader, cleanup } = mountUploader();

    await failHead(uploader);
    uploader.retry("message-1");
    world.toasts[0]?.options?.action.onClick();

    await vi.waitFor(() => expect(world.pageUploads).toHaveLength(2));
    await new Promise((resolve) => setTimeout(resolve, 0));

    expect(world.pageUploads.map(({ name }) => name)).toEqual(["deck.png", "deck.png"]);
    expect(world.dismissed).toEqual(["staged-failure:message-1"]);
    expect(
      Option.map(await stored("message-1"), ({ state, files }) => [state, files[0]?.failed]),
    ).toEqual(Option.some(["pending", false]));

    world.pageUploads.at(-1)?.succeed("upload-deck-again");

    await vi.waitFor(() =>
      expect(world.publishes.map(({ messageId }) => messageId)).toEqual([
        "message-1",
        "message-2",
        "message-3",
      ]),
    );
    cleanup();
  });

  it("tells the server which upload failed and clears it before Retry runs the message again", async () => {
    const { uploader, cleanup } = mountUploader();

    uploader.stage(stagedSend({ uploads: [imageUpload("deck.png")] }));
    (await uploadOf("deck.png")).refuse();

    await vi.waitFor(() =>
      expect(statesOf(uploader, ["message-1"])).toEqual([["message-1", "failed"]]),
    );
    await vi.waitFor(() =>
      expect(world.marks).toEqual([
        { messageId: "message-1", failedLocalIds: ["local-deck.png"], product: "web" },
      ]),
    );

    uploader.retry("message-1");

    await vi.waitFor(() => expect(world.pageUploads).toHaveLength(2));
    expect(world.marks).toEqual([
      { messageId: "message-1", failedLocalIds: ["local-deck.png"], product: "web" },
      { messageId: "message-1", failedLocalIds: [], product: "web" },
    ]);
    cleanup();
  });

  it("keeps the row failed and still retries when the server refuses the failed mark", async () => {
    world.refuseMark = true;

    const { uploader, cleanup } = mountUploader();

    uploader.stage(stagedSend({ uploads: [imageUpload("deck.png")] }));
    (await uploadOf("deck.png")).refuse();

    await vi.waitFor(() => expect(world.marks).toHaveLength(1));
    await vi.waitFor(() =>
      expect(statesOf(uploader, ["message-1"])).toEqual([["message-1", "failed"]]),
    );

    uploader.retry("message-1");

    await vi.waitFor(() => expect(world.pageUploads).toHaveLength(2));
    expect(world.marks).toHaveLength(2);
    expect(statesOf(uploader, ["message-1"])).toEqual([["message-1", "uploading"]]);
    cleanup();
  });

  it("drops a failed row, its entry and its uploads on Delete and publishes the queue in order", async () => {
    const { uploader, cleanup } = mountUploader();
    const { composer, restored } = fakeComposer();

    uploader.registerComposer("circleChat:team-launch", composer);
    await failHead(uploader);
    uploader.discard({ messageId: "message-1", kind: "circle" });

    expect(uploader.holds("message-1")).toBe(false);
    expect(callsTo("circleChat.dropStaged")).toEqual([{ messageId: "message-1" }]);
    expect(world.dismissed).toEqual(["staged-failure:message-1"]);

    await vi.waitFor(() =>
      expect(world.publishes.map(({ messageId }) => messageId)).toEqual(["message-2", "message-3"]),
    );
    expect(Option.isNone(await stored("message-1"))).toBe(true);
    expect(world.pageUploads).toHaveLength(1);
    expect(restored).toEqual([]);
    cleanup();
  });

  it("toasts and gives the draft back when the publish is refused", async () => {
    world.refusePublish = true;

    const { uploader, cleanup } = mountUploader();
    const { composer, restored } = fakeComposer();

    uploader.registerComposer("circleChat:team-launch", composer);
    uploader.stage(stagedSend({ uploads: [imageUpload("deck.png")] }));
    (await uploadOf("deck.png")).succeed("upload-deck");

    await vi.waitFor(() =>
      expect(world.toasts.map(({ message }) => message)).toEqual([
        m.circle_chat_composer_send_failed(),
      ]),
    );
    await vi.waitFor(() => expect(restored).toHaveLength(1));
    expect(restored[0]?.body).toEqual(TYPED);
    expect(restored[0]?.uploads.map(({ status }) => status)).toEqual(["uploaded"]);
    expect(world.drops).toEqual(["message-1"]);
    expect(uploader.holds("message-1")).toBe(false);
    expect(world.toasts[0]?.options).toBeUndefined();
    cleanup();
  });

  it("shows one toast and gives the draft back when the server rejects the staged send", async () => {
    world.workerAccepts = true;

    const { uploader, cleanup } = mountUploader();
    const { composer, restored } = fakeComposer();

    uploader.registerComposer("circleChat:team-launch", composer);
    uploader.stage(stagedSend());
    await vi.waitFor(() => expect(sendTo("circleChat.send", "message-1")).toBeDefined());
    world.definitions
      .get("circleChat.send")
      ?.onServerFailure?.({ phase: "server", error: new Error("rejected") }, { id: "message-1" });

    expect(world.toasts.map(({ message }) => message)).toEqual([
      m.circle_chat_composer_send_failed(),
    ]);
    expect(uploader.holds("message-1")).toBe(false);
    await vi.waitFor(() => expect(restored.map(({ uploads }) => uploads.length)).toEqual([2]));
    cleanup();
  });

  it("stops the uploads and drops the row when the author deletes it", async () => {
    const { uploader, cleanup } = mountUploader();

    uploader.stage(stagedSend());
    await uploadOf("deck.png");
    uploader.discard({ messageId: "message-1", kind: "circle" });

    expect(uploader.holds("message-1")).toBe(false);
    expect(callsTo("circleChat.dropStaged")).toEqual([{ messageId: "message-1" }]);
    await vi.waitFor(async () => expect(Option.isNone(await stored("message-1"))).toBe(true));
    cleanup();
  });

  it("runs a message the network deferred again once the browser is back online", async () => {
    world.workerAccepts = true;
    await seed([storedEntry()]);

    const { uploader, cleanup } = mountUploader();

    uploader.resume();
    await vi.waitFor(() => expect(world.workerRuns).toEqual(["message-stored"]));

    world.listener.current?.({ kind: "deferred", messageId: "message-stored" });

    await vi.waitFor(() =>
      expect(statesOf(uploader, ["message-stored"])).toEqual([["message-stored", "failed"]]),
    );
    await vi.waitFor(() => expect(world.toasts).toHaveLength(1));
    expect(world.pageUploads).toEqual([]);

    window.dispatchEvent(new Event("online"));

    (await uploadOf("sheet.png")).succeed("upload-sheet");

    await vi.waitFor(() =>
      expect(world.publishes.map(({ messageId }) => messageId)).toEqual(["message-stored"]),
    );
    expect(world.dismissed).toEqual(["staged-failure:message-stored"]);
    cleanup();
  });

  it("keeps an uploaded message the server never confirmed pending when its publish defers, and runs it again online", async () => {
    world.workerAccepts = true;
    await seed([storedEntry({ files: [{ ...SHEET, uploadedId: "upload-sheet" }] })]);

    const { uploader, cleanup } = mountUploader();

    uploader.resume();
    await vi.waitFor(() => expect(world.workerRuns).toEqual(["message-stored"]));

    world.listener.current?.({ kind: "deferred", messageId: "message-stored" });
    await new Promise((resolve) => setTimeout(resolve, 0));

    expect(world.toasts).toEqual([]);
    expect(world.drops).toEqual([]);
    expect(uploader.holds("message-stored")).toBe(true);
    expect(statesOf(uploader, ["message-stored"])).not.toEqual([["message-stored", "failed"]]);
    expect(Option.map(await stored("message-stored"), ({ state }) => state)).toEqual(
      Option.some("pending"),
    );

    window.dispatchEvent(new Event("online"));

    await vi.waitFor(() => expect(world.workerRuns).toEqual(["message-stored", "message-stored"]));
    cleanup();
  });

  it("keeps the page from closing while a failed message lives only in this page", async () => {
    world.store.current = {
      ...makeMemoryStagedStore(),
      put: () => Effect.fail(new StagedStoreUnavailable()),
    };

    const { uploader, cleanup } = mountUploader();

    uploader.stage(stagedSend({ uploads: [imageUpload("deck.png")] }));

    const deck = await uploadOf("deck.png");

    expect(uploader.unsaved).toBe(false);
    expect(uploader.workerCanFinish()).toBe(true);

    deck.refuse();

    await vi.waitFor(() =>
      expect(statesOf(uploader, ["message-1"])).toEqual([["message-1", "failed"]]),
    );
    expect(uploader.unsaved).toBe(true);
    expect(uploader.workerCanFinish()).toBe(false);

    uploader.discard({ messageId: "message-1", kind: "circle" });

    expect(uploader.unsaved).toBe(false);
    expect(uploader.workerCanFinish()).toBe(true);
    cleanup();
  });
});

describe("createStagedUploader rows the server dropped", () => {
  it("gives the draft back to its composer with a toast and releases the queue behind it", async () => {
    world.workerAccepts = true;
    await seed([
      storedEntry(),
      storedEntry({
        messageId: "message-queued",
        queue: "message-stored",
        files: [],
        order: Date.now() - 30_000,
      }),
    ]);

    const { uploader, cleanup } = mountUploader();
    const { composer, restored } = fakeComposer();

    uploader.registerComposer("circleChat:team-launch", composer);
    uploader.resume();
    await vi.waitFor(() => expect(world.workerRuns).toEqual(["message-stored", "message-queued"]));

    await Effect.runPromise(
      storeOf().update("message-stored", (entry) => ({ ...entry, state: "gone" })),
    );
    world.listener.current?.({ kind: "gone", messageId: "message-stored" });

    await vi.waitFor(() => expect(restored).toHaveLength(1));
    expect(restored[0]?.body).toEqual(TYPED);
    expect(restored[0]?.uploads.map(({ localId }) => localId)).toEqual(["local-sheet"]);
    expect(world.toasts.map(({ message }) => message)).toEqual([
      m.circle_chat_composer_send_returned(),
    ]);
    expect(uploader.holds("message-stored")).toBe(false);
    await vi.waitFor(async () => expect(Option.isNone(await stored("message-stored"))).toBe(true));
    await vi.waitFor(() =>
      expect(world.workerRuns).toEqual(["message-stored", "message-queued", "message-queued"]),
    );

    world.listener.current?.({ kind: "gone", messageId: "message-stored" });
    await new Promise((resolve) => setTimeout(resolve, 0));

    expect(restored).toHaveLength(1);
    expect(world.toasts).toHaveLength(1);
    cleanup();
  });

  it("never gives back a message this page published", async () => {
    const { uploader, cleanup } = mountUploader();
    const { composer, restored } = fakeComposer();

    uploader.registerComposer("circleChat:team-launch", composer);
    uploader.stage(stagedSend({ uploads: [imageUpload("deck.png")] }));
    (await uploadOf("deck.png")).succeed("upload-deck");

    await vi.waitFor(() => expect(world.publishes).toHaveLength(1));
    await vi.waitFor(() => expect(uploader.holds("message-1")).toBe(false));
    expect(Option.isNone(await stored("message-1"))).toBe(true);

    world.listener.current?.({ kind: "gone", messageId: "message-1" });
    await new Promise((resolve) => setTimeout(resolve, 0));

    expect(restored).toEqual([]);
    expect(world.toasts).toEqual([]);
    cleanup();
  });

  it("waits for the composer, then gives back every dropped message in queue order without a toast", async () => {
    await seed([
      storedEntry({
        messageId: "message-first",
        state: "gone",
        files: [],
        order: Date.now() - 50_000,
      }),
      storedEntry({
        messageId: "message-second",
        state: "gone",
        body: { type: "doc", content: [paragraph("Chart")] },
        order: Date.now() - 40_000,
      }),
    ]);

    const { uploader, cleanup } = mountUploader();

    uploader.resume();

    await vi.waitFor(() => expect(uploader.holds("message-second")).toBe(true));
    expect(Option.isSome(await stored("message-first"))).toBe(true);

    const { composer, restored } = fakeComposer();

    uploader.registerComposer("circleChat:team-launch", composer);

    await vi.waitFor(() => expect(restored).toHaveLength(1));
    expect(restored[0]?.body).toEqual({
      type: "doc",
      content: [paragraph("Deck"), { type: "paragraph" }, paragraph("Chart")],
    });
    expect(restored[0]?.uploads.map(({ localId }) => localId)).toEqual(["local-sheet"]);
    expect(world.toasts).toEqual([]);
    expect(world.pageUploads).toEqual([]);
    await vi.waitFor(async () => expect(Option.isNone(await stored("message-second"))).toBe(true));
    expect(Option.isNone(await stored("message-first"))).toBe(true);
    cleanup();
  });
});

describe("createStagedUploader messages past the server's sweep", () => {
  const CHART = { type: "doc", content: [paragraph("Chart")] };

  const sweptQueue = (sentAt: number) => [
    storedEntry({ state: "failed", files: [{ ...SHEET, failed: true }], sentAt, order: sentAt }),
    storedEntry({
      messageId: "message-queued",
      queue: "message-stored",
      body: CHART,
      files: [],
      sentAt: sentAt + 30_000,
      order: sentAt + 30_000,
    }),
  ];

  it("gives a failed message back with the queue behind it, in order and without a toast, on start", async () => {
    await seed(sweptQueue(Date.now() - SWEEP_AGE_MS - 60_000));

    const { uploader, cleanup } = mountUploader();
    const { composer, restored } = fakeComposer();

    uploader.registerComposer("circleChat:team-launch", composer);
    uploader.resume();

    await vi.waitFor(() => expect(restored).toHaveLength(1));
    expect(restored[0]?.body).toEqual({
      type: "doc",
      content: [paragraph("Deck"), { type: "paragraph" }, paragraph("Chart")],
    });
    expect(restored[0]?.uploads.map(({ localId }) => localId)).toEqual(["local-sheet"]);
    expect(world.toasts).toEqual([]);
    expect(world.pageUploads).toEqual([]);
    expect(world.publishes).toEqual([]);
    expect(uploader.holds("message-stored")).toBe(false);
    expect(uploader.holds("message-queued")).toBe(false);
    await vi.waitFor(async () => expect(Option.isNone(await stored("message-queued"))).toBe(true));
    expect(Option.isNone(await stored("message-stored"))).toBe(true);
    cleanup();
  });

  it("gives back an uploaded message the server never confirmed once it is past the sweep, on start", async () => {
    const sentAt = Date.now() - SWEEP_AGE_MS - 60_000;

    await seed([
      storedEntry({ files: [{ ...SHEET, uploadedId: "upload-sheet" }], sentAt, order: sentAt }),
    ]);

    const { uploader, cleanup } = mountUploader();
    const { composer, restored } = fakeComposer();

    uploader.registerComposer("circleChat:team-launch", composer);
    uploader.resume();

    await vi.waitFor(() => expect(restored).toHaveLength(1));
    await new Promise((resolve) => setTimeout(resolve, 0));

    expect(restored[0]?.body).toEqual(TYPED);
    expect(restored[0]?.uploads.map(({ localId }) => localId)).toEqual(["local-sheet"]);
    expect(world.toasts).toEqual([]);
    expect(world.publishes).toEqual([]);
    expect(uploader.holds("message-stored")).toBe(false);
    await vi.waitFor(async () => expect(Option.isNone(await stored("message-stored"))).toBe(true));
    cleanup();
  });

  it("keeps a failed message younger than the sweep failed, with its queue waiting", async () => {
    await seed(sweptQueue(Date.now() - SWEEP_AGE_MS + 60 * 60_000));

    const { uploader, cleanup } = mountUploader();
    const { composer, restored } = fakeComposer();

    uploader.registerComposer("circleChat:team-launch", composer);
    uploader.resume();

    await vi.waitFor(() =>
      expect(statesOf(uploader, ["message-stored", "message-queued"])).toEqual([
        ["message-stored", "failed"],
        ["message-queued", "queued"],
      ]),
    );

    window.dispatchEvent(new Event("online"));
    await new Promise((resolve) => setTimeout(resolve, 0));

    expect(restored).toEqual([]);
    expect(world.toasts).toEqual([]);
    expect(world.publishes).toEqual([]);
    expect(statesOf(uploader, ["message-stored", "message-queued"])).toEqual([
      ["message-stored", "failed"],
      ["message-queued", "queued"],
    ]);
    expect(Option.isSome(await stored("message-stored"))).toBe(true);
    expect(Option.isSome(await stored("message-queued"))).toBe(true);
    cleanup();
  });

  it("never expires a message mid-upload, and gives back the failed head before it with a toast", async () => {
    const { uploader, cleanup } = mountUploader();
    const { composer, restored } = fakeComposer();

    uploader.registerComposer("circleChat:team-launch", composer);
    uploader.stage(stagedSend({ uploads: [imageUpload("deck.png")] }));
    const deck = await uploadOf("deck.png");

    uploader.stage(
      stagedSend({ id: "message-2", body: CHART, uploads: [imageUpload("chart.png")] }),
    );
    const chart = await uploadOf("chart.png");

    deck.refuse();
    await vi.waitFor(() => expect(world.toasts).toHaveLength(1));
    expect(statesOf(uploader, ["message-1"])).toEqual([["message-1", "failed"]]);

    vi.setSystemTime(Date.now() + SWEEP_AGE_MS + 60_000);
    window.dispatchEvent(new Event("online"));

    await vi.waitFor(() => expect(restored).toHaveLength(1));
    expect(restored[0]?.body).toEqual(TYPED);
    expect(restored[0]?.uploads.map(({ localId }) => localId)).toEqual(["local-deck.png"]);
    expect(world.toasts).toHaveLength(2);
    expect(world.toasts.at(-1)?.message).toBe(m.circle_chat_composer_send_returned());
    expect(uploader.holds("message-2")).toBe(true);
    expect(Option.map(await stored("message-2"), ({ state }) => state)).toEqual(
      Option.some("pending"),
    );

    chart.succeed("upload-chart");

    await vi.waitFor(() =>
      expect(world.publishes.map(({ messageId }) => messageId)).toEqual(["message-2"]),
    );
    cleanup();
  });

  it("keeps a message another runner holds, with everything after it, and gives back the head", async () => {
    world.workerAccepts = true;

    const sentAt = Date.now() - SWEEP_AGE_MS - 60_000;

    await seed([
      ...sweptQueue(sentAt),
      storedEntry({
        messageId: "message-after",
        queue: "message-stored",
        files: [],
        sentAt: sentAt + 40_000,
        order: sentAt + 40_000,
      }),
    ]);

    const gate = Effect.runSync(Deferred.make<void>());
    const runner = Effect.runFork(withStagedLock("message-queued", Deferred.await(gate)));
    const { uploader, cleanup } = mountUploader();
    const { composer, restored } = fakeComposer();

    uploader.registerComposer("circleChat:team-launch", composer);
    uploader.resume();

    await vi.waitFor(() => expect(restored).toHaveLength(1));
    expect(restored[0]?.body).toEqual(TYPED);
    expect(world.toasts).toEqual([]);
    expect(uploader.holds("message-queued")).toBe(true);
    expect(uploader.holds("message-after")).toBe(true);
    expect(Option.map(await stored("message-after"), ({ state }) => state)).toEqual(
      Option.some("pending"),
    );

    await Effect.runPromise(Deferred.succeed(gate, undefined));
    await Effect.runPromise(Fiber.join(runner));
    cleanup();
  });

  it("shows a returned message still on the server as Not sent and keeps its draft on Delete", async () => {
    await seed(sweptQueue(Date.now() - SWEEP_AGE_MS - 60_000).slice(0, 1));

    const { uploader, cleanup } = mountUploader();

    uploader.resume();

    await vi.waitFor(() =>
      expect(statesOf(uploader, ["message-stored"])).toEqual([["message-stored", "notSent"]]),
    );

    uploader.discard({ messageId: "message-stored", kind: "circle" });

    expect(callsTo("circleChat.dropStaged")).toEqual([{ messageId: "message-stored" }]);
    expect(Option.isSome(await stored("message-stored"))).toBe(true);

    const { composer, restored } = fakeComposer();

    uploader.registerComposer("circleChat:team-launch", composer);

    await vi.waitFor(() => expect(restored).toHaveLength(1));
    expect(restored[0]?.body).toEqual(TYPED);
    cleanup();
  });
});

describe("createStagedUploader Not sent", () => {
  it("marks this device's rows with no saved upload as Not sent, and the queue behind them", async () => {
    const { uploader, cleanup } = mountUploader();

    uploader.resume();

    const deviceId = await Effect.runPromise(storeOf().deviceId);
    const upload = (owner: string) => ({
      localId: `local-${owner}`,
      deviceId: owner,
      kind: "file" as const,
      fileName: "deck.pdf",
      mimeType: "application/pdf",
      size: 3,
    });

    await vi.waitFor(() =>
      expect(
        uploader.rowStates([{ messageId: "lost", uploads: [upload(deviceId)] }]).get("lost"),
      ).toBe("notSent"),
    );

    const states = uploader.rowStates([
      { messageId: "lost", uploads: [upload(deviceId)] },
      { messageId: "lost-queued", uploads: [] },
      { messageId: "elsewhere", uploads: [upload("device-phone")] },
      { messageId: "elsewhere-queued", uploads: [] },
    ]);

    expect([...states.entries()]).toEqual([
      ["lost", "notSent"],
      ["lost-queued", "notSent"],
      ["elsewhere", "uploading"],
      ["elsewhere-queued", "queued"],
    ]);
    cleanup();
  });

  it("shows a row another device failed as not sent there, and one it's still sending as uploading", async () => {
    const { uploader, cleanup } = mountUploader();
    const upload = (localId: string, owner: string, failed?: boolean) => ({
      localId,
      deviceId: owner,
      kind: "file" as const,
      fileName: "deck.pdf",
      mimeType: "application/pdf",
      size: 3,
      ...(failed === undefined ? {} : { failed }),
    });
    const failedElsewhere = {
      messageId: "failed-elsewhere",
      uploads: [upload("local-deck", "device-phone", true), upload("local-sheet", "device-phone")],
    };

    expect(uploader.rowStates([failedElsewhere]).get("failed-elsewhere")).toBe("uploading");

    uploader.resume();

    const deviceId = await Effect.runPromise(storeOf().deviceId);

    await vi.waitFor(() =>
      expect(uploader.rowStates([failedElsewhere]).get("failed-elsewhere")).toBe("failedElsewhere"),
    );

    const states = uploader.rowStates([
      failedElsewhere,
      { messageId: "failed-elsewhere-queued", uploads: [] },
      { messageId: "cleared-elsewhere", uploads: [upload("local-deck", "device-phone", false)] },
      { messageId: "uploading-elsewhere", uploads: [upload("local-deck", "device-phone")] },
      { messageId: "failed-here", uploads: [upload("local-deck", deviceId, true)] },
    ]);

    expect([...states.entries()]).toEqual([
      ["failed-elsewhere", "failedElsewhere"],
      ["failed-elsewhere-queued", "queued"],
      ["cleared-elsewhere", "uploading"],
      ["uploading-elsewhere", "uploading"],
      ["failed-here", "notSent"],
    ]);
    cleanup();
  });

  it("drops a staged row from another device without holding its files", () => {
    const { uploader, cleanup } = mountUploader();

    uploader.discard({ messageId: "message-elsewhere", kind: "direct" });

    expect(callsTo("message.dropStaged")).toEqual([{ messageId: "message-elsewhere" }]);
    cleanup();
  });
});

describe("createStagedUploader published rows Zero still lists", () => {
  const ownUpload = (deviceId: string) => ({
    localId: "local-deck",
    deviceId,
    kind: "file" as const,
    fileName: "deck.pdf",
    mimeType: "application/pdf",
    size: 3,
  });

  it("reads a row published before the page opened as publishing, and an unmarked one as Not sent", async () => {
    await Effect.runPromise(storeOf().markPublished("message-published", Date.now()));

    const { uploader, cleanup } = mountUploader();

    uploader.resume();

    const deviceId = await Effect.runPromise(storeOf().deviceId);
    const rows = [
      { messageId: "message-published", uploads: [ownUpload(deviceId)] },
      { messageId: "message-lost", uploads: [ownUpload(deviceId)] },
    ];

    await vi.waitFor(() =>
      expect([...uploader.rowStates(rows).entries()]).toEqual([
        ["message-published", "publishing"],
        ["message-lost", "notSent"],
      ]),
    );
    cleanup();
  });

  it("keeps a row it saw publish as publishing after the hand-off ends", async () => {
    world.workerAccepts = true;
    await seed([storedEntry()]);

    const { uploader, cleanup } = mountUploader();

    uploader.resume();
    await vi.waitFor(() => expect(world.workerRuns).toEqual(["message-stored"]));

    const deviceId = await Effect.runPromise(storeOf().deviceId);
    const rows = [
      { messageId: "message-stored", uploads: [ownUpload(deviceId)] },
      { messageId: "message-lost", uploads: [ownUpload(deviceId)] },
    ];

    await Effect.runPromise(storeOf().take("message-stored"));
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    world.listener.current?.({ kind: "publishing", messageId: "message-stored" });
    world.listener.current?.({ kind: "published", messageId: "message-stored" });

    expect(uploader.isHandingOff("message-stored")).toBe(true);

    vi.advanceTimersByTime(2000);

    expect(uploader.holds("message-stored")).toBe(false);
    expect(uploader.isHandingOff("message-stored")).toBe(false);
    expect([...uploader.rowStates(rows).entries()]).toEqual([
      ["message-stored", "publishing"],
      ["message-lost", "notSent"],
    ]);
    cleanup();
  });
});
