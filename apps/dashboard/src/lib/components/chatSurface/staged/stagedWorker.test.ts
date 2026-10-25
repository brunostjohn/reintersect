import type { StagedEntry, StagedEvent, StagedRunOutcome, StagedStoreShape } from "./types";
import { Deferred, Effect, Fiber, Option } from "effect";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { STAGED_CHANNEL_NAME, STAGED_HAND_OFF_MESSAGE } from "./stagedChannel";
import { withStagedLock } from "./stagedLocks";
import { makeMemoryStagedStore } from "./stagedStore";
import { makeStagedWorker } from "./stagedWorker";

const world = vi.hoisted(() => ({
  store: { current: undefined as StagedStoreShape | undefined },
}));

vi.mock("./stagedStore", async (importOriginal) => {
  const actual = await importOriginal<typeof import("./stagedStore")>();
  const effect = await import("effect");

  return {
    ...actual,
    indexedDbStagedStore: effect.Effect.sync(() => {
      if (world.store.current === undefined) throw new Error("Expected a staged store");

      return world.store.current;
    }),
  };
});

const ORIGIN = "https://api.reintersect.test";

const DECK_BYTES = 256 * 1024;

const ENTRY: StagedEntry = {
  messageId: "message-1",
  memberId: "member-sam",
  target: { kind: "circle", teamId: "team-launch", postId: undefined },
  composerKey: "circleChat:team-launch",
  body: { type: "doc", content: [] },
  replyToMessageId: undefined,
  memo: false,
  product: "pwa",
  sentAt: 1000,
  order: 1000,
  queue: "message-1",
  conversationIds: undefined,
  files: [
    {
      localId: "local-deck",
      kind: "image",
      blob: new Blob([new Uint8Array(DECK_BYTES)], { type: "image/png" }),
      fileName: "deck.png",
      mimeType: "image/png",
      fileSize: DECK_BYTES,
    },
  ],
  state: "pending",
};

const UPLOAD_URL = `${ORIGIN}/files/upload`;

const publishUrl = (messageId: string) => `${ORIGIN}/chat/staged/${messageId}/publish`;

const stubFetch = (uploadGate: Effect.Effect<void> = Effect.void) => {
  const fetch = vi.fn(async (url: string | URL, init: RequestInit) => {
    if (String(url).endsWith("/files/upload")) {
      await new Response(init.body).arrayBuffer();
      await Effect.runPromise(uploadGate);

      return Response.json({ id: "upload-deck" });
    }

    return Response.json({ published: true });
  });

  vi.stubGlobal("fetch", fetch);

  return fetch;
};

const holdLock = async (messageId: string) => {
  const acquired = Effect.runSync(Deferred.make<void>());
  const release = Effect.runSync(Deferred.make<void>());
  const holder = Effect.runFork(
    withStagedLock(
      messageId,
      Deferred.succeed(acquired, undefined).pipe(Effect.andThen(Deferred.await(release))),
    ),
  );

  await Effect.runPromise(Deferred.await(acquired));

  return () =>
    Effect.runPromise(
      Deferred.succeed(release, undefined).pipe(Effect.andThen(Fiber.join(holder))),
    );
};

interface FakeLockOptions {
  readonly ifAvailable?: boolean;
}

type FakeLockCallback = (lock: { readonly name: string } | null) => unknown;

const browserLocks = () => {
  const held = new Set<string>();
  const waiting = new Map<string, Array<() => void>>();

  const release = (name: string) =>
    setTimeout(() => {
      held.delete(name);
      waiting.get(name)?.shift()?.();
    }, 0);

  const grant = async (name: string, callback: FakeLockCallback) => {
    held.add(name);

    try {
      return await callback({ name });
    } finally {
      release(name);
    }
  };

  return {
    request: (name: string, options: FakeLockOptions, callback: FakeLockCallback) => {
      if (!held.has(name)) return grant(name, callback);
      if (options.ifAvailable === true) return Promise.resolve(callback(null));

      return new Promise((resolve) => {
        waiting.set(name, [...(waiting.get(name) ?? []), () => resolve(grant(name, callback))]);
      });
    },
  };
};

const makeWorker = () =>
  makeStagedWorker({ apiOrigin: ORIGIN, registerSync: vi.fn(() => Promise.resolve()) });

const seed = async () => {
  const store = makeMemoryStagedStore();

  world.store.current = store;
  await Effect.runPromise(store.put(ENTRY));
  await Effect.runPromise(store.setActiveMember("member-sam"));

  return store;
};

const requestedUrls = (fetch: ReturnType<typeof stubFetch>) =>
  fetch.mock.calls.map(([url]) => String(url));

const nextTurn = () => new Promise((resolve) => setTimeout(resolve, 0));

interface SettledByPage {
  readonly label: string;
  readonly settle: (store: StagedStoreShape) => Effect.Effect<unknown, unknown>;
  readonly outcome: StagedRunOutcome;
}

const SETTLED_BY_PAGE: ReadonlyArray<SettledByPage> = [
  { label: "published", settle: (store) => store.take("message-1"), outcome: "gone" },
  {
    label: "dropped",
    settle: (store) => store.update("message-1", (entry) => ({ ...entry, state: "failed" })),
    outcome: "failed",
  },
];

beforeEach(() => vi.stubGlobal("navigator", {}));

afterEach(() => vi.unstubAllGlobals());

describe("makeStagedWorker", () => {
  it("skips a message a page holds and runs it once the page lets go", async () => {
    await seed();

    const fetch = stubFetch();
    const worker = makeWorker();
    const release = await holdLock("message-1");

    await expect(worker.run("message-1")).resolves.toBe("held");
    expect(fetch).not.toHaveBeenCalled();

    await release();

    await expect(worker.run("message-1")).resolves.toBe("published");
    expect(fetch.mock.calls.map(([url]) => String(url))).toEqual([
      `${ORIGIN}/files/upload`,
      `${ORIGIN}/chat/staged/message-1/publish`,
    ]);
  });

  it("leaves the sync unfinished while a page holds a message, so the browser retries", async () => {
    await seed();
    stubFetch();

    const worker = makeWorker();
    const release = await holdLock("message-1");

    await expect(worker.sync()).rejects.toThrow();
    await release();
    await expect(worker.sync()).resolves.toEqual(["published"]);
  });

  it("broadcasts upload progress when the request body can stream", async () => {
    await seed();

    const fetch = stubFetch();
    const listener = new BroadcastChannel(STAGED_CHANNEL_NAME);
    const events: StagedEvent[] = [];

    listener.onmessage = ({ data }) => events.push(data);

    await expect(makeWorker().run("message-1")).resolves.toBe("published");
    expect(fetch.mock.calls[0]?.[1]).toMatchObject({ duplex: "half" });
    await vi.waitFor(() => expect(events.map(({ kind }) => kind)).toContain("published"));

    const progress = events.flatMap((event) => (event.kind === "progress" ? [event] : []));

    expect(progress.length).toBeGreaterThan(0);
    expect(progress.every(({ localId }) => localId === "local-deck")).toBe(true);
    expect(progress.map((event) => event.progress)).toEqual(
      [...progress.map((event) => event.progress)].sort((left, right) => left - right),
    );
    expect(progress.at(-1)?.progress).toBe(100);
    listener.close();
  });
});

describe("makeStagedWorker adopt", () => {
  it("waits for a closing page to let go of a message, then uploads and publishes it once", async () => {
    await seed();

    const fetch = stubFetch();
    const release = await holdLock("message-1");
    const adopting = makeWorker().adopt(["message-1"]);

    await nextTurn();
    expect(fetch).not.toHaveBeenCalled();

    await release();

    await expect(adopting).resolves.toEqual(["published"]);
    expect(requestedUrls(fetch)).toEqual([UPLOAD_URL, publishUrl("message-1")]);
  });

  it("uploads and publishes once the page lets go when a released lock frees a moment later", async () => {
    vi.stubGlobal("navigator", { locks: browserLocks() });
    await seed();

    const fetch = stubFetch();
    const release = await holdLock("message-1");
    const adopting = makeWorker().adopt(["message-1"]);

    await nextTurn();
    expect(fetch).not.toHaveBeenCalled();

    await release();

    await expect(adopting).resolves.toEqual(["published"]);
    expect(requestedUrls(fetch)).toEqual([UPLOAD_URL, publishUrl("message-1")]);
  });

  it.each(SETTLED_BY_PAGE)(
    "skips a message the page $label before it let go",
    async ({ settle, outcome }) => {
      const store = await seed();
      const fetch = stubFetch();
      const release = await holdLock("message-1");
      const adopting = makeWorker().adopt(["message-1"]);

      await Effect.runPromise(settle(store));
      await release();

      await expect(adopting).resolves.toEqual([outcome]);
      expect(fetch).not.toHaveBeenCalled();
    },
  );

  it("runs once when a reload hands the same message over while the adopt waits", async () => {
    await seed();

    const fetch = stubFetch();
    const worker = makeWorker();
    const release = await holdLock("message-1");
    const adopting = worker.adopt(["message-1"]);

    await expect(worker.run("message-1")).resolves.toBe("held");
    await release();

    await expect(adopting).resolves.toEqual(["published"]);
    expect(requestedUrls(fetch)).toEqual([UPLOAD_URL, publishUrl("message-1")]);
  });

  it("runs once when a reload resumes the message as the page lets go", async () => {
    await seed();

    const fetch = stubFetch();
    const worker = makeWorker();
    const release = await holdLock("message-1");
    const adopting = worker.adopt(["message-1"]);

    await release();

    const outcomes = await Promise.all([adopting, worker.run("message-1")]);

    expect(outcomes.flat()).toContain("published");
    expect(requestedUrls(fetch)).toEqual([UPLOAD_URL, publishUrl("message-1")]);
  });

  it("runs once when the adopt arrives while a resumed run is uploading", async () => {
    await seed();

    const gate = Effect.runSync(Deferred.make<void>());
    const fetch = stubFetch(Deferred.await(gate));
    const worker = makeWorker();
    const resumed = worker.run("message-1");

    await vi.waitFor(() => expect(fetch).toHaveBeenCalledOnce());

    const adopting = worker.adopt(["message-1"]);

    await nextTurn();
    await Effect.runPromise(Deferred.succeed(gate, undefined));

    await expect(resumed).resolves.toBe("published");
    await expect(adopting).resolves.toEqual(["gone"]);
    expect(requestedUrls(fetch)).toEqual([UPLOAD_URL, publishUrl("message-1")]);
  });

  it("keeps an uploaded message whose row isn't on the server yet and asks for a sync retry", async () => {
    const store = await seed();

    await Effect.runPromise(
      store.put({
        ...ENTRY,
        files: ENTRY.files.map((file) => ({ ...file, uploadedId: "upload-deck" })),
      }),
    );

    const fetch = stubFetch();
    const registerSync = vi.fn(() => Promise.resolve());

    fetch.mockImplementation(async () => new Response(null, { status: 404 }));
    vi.useFakeTimers();

    try {
      const adopting = makeStagedWorker({ apiOrigin: ORIGIN, registerSync }).adopt(["message-1"]);

      await vi.advanceTimersByTimeAsync(60_000);
      await expect(adopting).resolves.toEqual(["deferred"]);
    } finally {
      vi.useRealTimers();
    }

    expect(requestedUrls(fetch)).toEqual(Array.from({ length: 6 }, () => publishUrl("message-1")));
    expect(registerSync).toHaveBeenCalledOnce();
    expect(
      Option.map(await Effect.runPromise(store.get("message-1")), ({ state, files }) => [
        state,
        files[0]?.uploadedId,
      ]),
    ).toEqual(Option.some(["pending", "upload-deck"]));
  });

  it("publishes a free message without waiting behind one the page still holds", async () => {
    const store = await seed();

    await Effect.runPromise(
      store.put({
        ...ENTRY,
        messageId: "message-2",
        queue: "message-2",
        sentAt: 2000,
        order: 2000,
      }),
    );

    const fetch = stubFetch();
    const release = await holdLock("message-1");
    const adopting = makeWorker().adopt(["message-1", "message-2"]);

    await vi.waitFor(() => expect(requestedUrls(fetch)).toContain(publishUrl("message-2")));
    expect(requestedUrls(fetch)).not.toContain(publishUrl("message-1"));

    await release();

    await expect(adopting).resolves.toEqual(["published", "published"]);
    expect(requestedUrls(fetch).filter((url) => url === UPLOAD_URL)).toHaveLength(2);
  });
});

const handedOver = (worker: ReturnType<typeof makeWorker>) => {
  const entries = worker.requestedHandOff({ type: STAGED_HAND_OFF_MESSAGE, entries: [ENTRY] });
  if (entries === undefined) throw new Error("Expected a hand-off");

  return entries;
};

describe("makeStagedWorker hand-off from memory", () => {
  beforeEach(() => vi.stubGlobal("navigator", { locks: browserLocks() }));

  it("publishes an entry the closing page kept only in memory once it lets go, exactly once", async () => {
    const saved = makeMemoryStagedStore();

    world.store.current = saved;

    const fetch = stubFetch();
    const worker = makeWorker();
    const release = await holdLock("message-1");
    const first = worker.handOff(handedOver(worker));
    const second = worker.handOff(handedOver(worker));

    await nextTurn();
    expect(fetch).not.toHaveBeenCalled();

    await release();

    const outcomes = await Promise.all([first, second]);

    expect(outcomes.flat().toSorted()).toEqual(["gone", "published"]);
    expect(requestedUrls(fetch)).toEqual([UPLOAD_URL, publishUrl("message-1")]);
    expect(Option.isNone(await Effect.runPromise(saved.get("message-1")))).toBe(true);
    await expect(Effect.runPromise(saved.list)).resolves.toEqual([]);
  });

  it("runs once when the same entry is handed over again while it uploads", async () => {
    world.store.current = makeMemoryStagedStore();

    const gate = Effect.runSync(Deferred.make<void>());
    const fetch = stubFetch(Deferred.await(gate));
    const worker = makeWorker();
    const first = worker.handOff(handedOver(worker));

    await vi.waitFor(() => expect(fetch).toHaveBeenCalledOnce());

    const second = worker.handOff(handedOver(worker));

    await nextTurn();
    await Effect.runPromise(Deferred.succeed(gate, undefined));

    await expect(first).resolves.toEqual(["published"]);
    await expect(second).resolves.toEqual(["gone"]);
    expect(requestedUrls(fetch)).toEqual([UPLOAD_URL, publishUrl("message-1")]);
  });

  it("ignores a hand-off whose entries don't match a staged entry", () => {
    const worker = makeWorker();

    expect(
      worker.requestedHandOff({
        type: STAGED_HAND_OFF_MESSAGE,
        entries: [{ ...ENTRY, files: [{ ...ENTRY.files[0], blob: "deck.png" }] }],
      }),
    ).toBeUndefined();
    expect(worker.requestedHandOff({ type: STAGED_HAND_OFF_MESSAGE, entries: [] })).toBeUndefined();
  });
});
