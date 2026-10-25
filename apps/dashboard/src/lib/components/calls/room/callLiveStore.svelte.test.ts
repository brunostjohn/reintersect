import type { CallLiveState, CallParticipantView } from "$lib/components/calls/types";
import type { CallRoomApi } from "./types";
import { toast } from "svelte-sonner";
import { afterEach, describe, expect, it, vi } from "vitest";
import { CallLiveStore } from "./callLiveStore.svelte";

vi.mock("svelte-sonner", () => ({ toast: { error: vi.fn() } }));

const encode = (value: unknown) => new TextEncoder().encode(JSON.stringify(value));

const itemWire = (id: string, atMs: number, overrides: Record<string, unknown> = {}) => ({
  id,
  kind: "action" as const,
  status: "open" as const,
  text: `Item ${id}`,
  quote: `I'll take ${id}`,
  seq: 4,
  atMs,
  speakerIdentity: "member:m2",
  speakerName: "Fabia",
  ownerParticipantId: "participant-fabia",
  ownerIdentity: "member:m2",
  ownerName: "Fabia",
  ownerMemberId: "m2",
  addresseeMemberId: null,
  addresseeName: null,
  reachesAt: null,
  createdAt: "2026-09-30T14:10:00.000Z",
  ...overrides,
});

const itemView = (id: string, atMs: number, overrides: Record<string, unknown> = {}) => ({
  ...itemWire(id, atMs),
  createdAt: Date.parse("2026-09-30T14:10:00.000Z"),
  ...overrides,
});

const liveState = (overrides: Partial<CallLiveState>): CallLiveState => ({
  listener: "listening",
  offRecordSince: null,
  echoes: [],
  headline: null,
  moments: [],
  agenda: null,
  doIts: [],
  items: [],
  topics: null,
  voices: null,
  speakers: [],
  ...overrides,
});

const participant = (identity: string, name: string) =>
  ({
    identity,
    name,
    kind: "member",
    memberId: identity.replace("member:", ""),
  }) as CallParticipantView;

const deferred = () => {
  const holder: { resolve?: () => void; reject?: (error: Error) => void } = {};
  const promise = new Promise<void>((resolve, reject) => {
    holder.resolve = resolve;
    holder.reject = reject;
  });

  return {
    promise,
    resolve: () => holder.resolve?.(),
    reject: () => holder.reject?.(new Error("refused")),
  };
};

const setup = (api: Partial<CallRoomApi> = {}) => {
  const loadLive = vi.fn(async (): Promise<CallLiveState | null> => null);
  const store = new CallLiveStore({
    api: { loadLive, ...api },
    participants: () => [participant("member:m2", "Fabia"), participant("member:m3", "Bruno")],
  });
  const emit = (value: unknown, topic: string) => store.receive(encode(value), topic);

  return { store, emit, loadLive };
};

afterEach(() => {
  vi.mocked(toast.error).mockClear();
});

describe("CallLiveStore items", () => {
  it("upserts items from the room by id, in call order", () => {
    const { store, emit } = setup();

    emit(itemWire("call_action_9", 9000), "call.item");
    emit(itemWire("call_action_3", 3000), "call.item");
    emit(itemWire("call_action_9", 9000, { status: "dismissed" }), "call.item");
    emit({ nope: true }, "call.item");

    expect(store.items.map(({ id, status }) => [id, status])).toEqual([
      ["call_action_3", "open"],
      ["call_action_9", "dismissed"],
    ]);
    expect(store.items[0]?.createdAt).toBe(Date.parse("2026-09-30T14:10:00.000Z"));
  });

  it("keeps the newest topics revision", () => {
    const { store, emit } = setup();

    emit({ revision: 2, topics: ["R&D grant sign-off"], atMs: 1 }, "call.topics");
    emit({ revision: 1, topics: ["pricing page"], atMs: 2 }, "call.topics");
    emit({ revision: "3" }, "call.topics");

    expect(store.topics).toEqual({ revision: 2, topics: ["R&D grant sign-off"] });
  });

  it("merges the live state without losing what the room already sent", async () => {
    const { store, emit, loadLive } = setup();

    emit(itemWire("call_action_5", 5000, { status: "dismissed" }), "call.item");
    emit({ revision: 4, topics: ["calls feature"], atMs: 1 }, "call.topics");
    loadLive.mockResolvedValueOnce(
      liveState({
        items: [itemView("call_action_5", 5000), itemView("call_note_2", 2000, { kind: "note" })],
        topics: { revision: 3, topics: ["older"] },
      }),
    );

    await store.load();

    expect(store.items.map(({ id, status }) => [id, status])).toEqual([
      ["call_note_2", "open"],
      ["call_action_5", "dismissed"],
    ]);
    expect(store.topics?.revision).toBe(4);
  });

  it("takes the live topics when the room has sent none", async () => {
    const { store, loadLive } = setup();

    loadLive.mockResolvedValueOnce(liveState({ topics: { revision: 1, topics: ["pricing"] } }));
    await store.load();

    expect(store.topics).toEqual({ revision: 1, topics: ["pricing"] });
  });

  it("forgets items and topics with the room", () => {
    const { store, emit } = setup();

    emit(itemWire("call_action_5", 5000), "call.item");
    emit({ revision: 1, topics: ["pricing"], atMs: 1 }, "call.topics");
    store.forgetRoom();

    expect(store.items).toEqual([]);
    expect(store.topics).toBeNull();
  });
});

describe("CallLiveStore dismissItem", () => {
  it("hides the item at once and keeps it hidden once the server agrees", async () => {
    const request = deferred();
    const dismissItem = vi.fn(() => request.promise);
    const { store, emit } = setup({ dismissItem });

    emit(itemWire("call_action_5", 5000), "call.item");
    const dismissing = store.dismissItem("call_action_5");

    expect(store.items[0]?.status).toBe("dismissed");
    expect(dismissItem).toHaveBeenCalledWith("call_action_5");

    request.resolve();
    await dismissing;

    expect(store.items[0]?.status).toBe("dismissed");
    expect(toast.error).not.toHaveBeenCalled();
  });

  it("brings the item back and says so when the server refuses", async () => {
    const { store, emit } = setup({ dismissItem: vi.fn(() => Promise.reject(new Error("no"))) });

    emit(itemWire("call_note_5", 5000, { kind: "note" }), "call.item");
    await store.dismissItem("call_note_5");

    expect(store.items[0]?.status).toBe("open");
    expect(toast.error).toHaveBeenCalledWith("Couldn't remove it. Try again.");
  });

  it("does nothing for an unknown or already dismissed item", async () => {
    const dismissItem = vi.fn(() => Promise.resolve());
    const { store, emit } = setup({ dismissItem });

    emit(itemWire("call_action_5", 5000, { status: "dismissed" }), "call.item");
    await store.dismissItem("call_action_5");
    await store.dismissItem("call_action_missing");

    expect(dismissItem).not.toHaveBeenCalled();
  });
});

describe("CallLiveStore reassignItem", () => {
  it("moves the owner at once, named from the room", async () => {
    const reassignItem = vi.fn(() => Promise.resolve());
    const { store, emit } = setup({ reassignItem });

    emit(itemWire("call_action_5", 5000), "call.item");
    const reassigning = store.reassignItem("call_action_5", "member:m3");

    expect(store.items[0]).toMatchObject({
      ownerIdentity: "member:m3",
      ownerName: "Bruno",
      ownerMemberId: "m3",
    });

    await reassigning;

    expect(reassignItem).toHaveBeenCalledWith("call_action_5", "member:m3");
    expect(toast.error).not.toHaveBeenCalled();
  });

  it("puts the owner back and says so when the server refuses", async () => {
    const { store, emit } = setup({ reassignItem: vi.fn(() => Promise.reject(new Error("no"))) });

    emit(itemWire("call_action_5", 5000), "call.item");
    await store.reassignItem("call_action_5", "member:m3");

    expect(store.items[0]).toMatchObject({ ownerIdentity: "member:m2", ownerName: "Fabia" });
    expect(toast.error).toHaveBeenCalledWith("Couldn't change the owner. Try again.");
  });

  it("keeps a newer version the room sent while the request was out", async () => {
    const request = deferred();
    const { store, emit } = setup({ reassignItem: vi.fn(() => request.promise) });

    emit(itemWire("call_action_5", 5000), "call.item");
    const reassigning = store.reassignItem("call_action_5", "member:m3");

    emit(itemWire("call_action_5", 5000, { status: "dismissed" }), "call.item");
    request.reject();
    await reassigning;

    expect(store.items[0]).toMatchObject({ status: "dismissed", ownerIdentity: "member:m2" });
  });

  it("skips a reassign to the current owner", async () => {
    const reassignItem = vi.fn(() => Promise.resolve());
    const { store, emit } = setup({ reassignItem });

    emit(itemWire("call_action_5", 5000), "call.item");
    await store.reassignItem("call_action_5", "member:m2");

    expect(reassignItem).not.toHaveBeenCalled();
  });
});
