import type { MemberPresenceRow, RealtimePresence } from "./directory.svelte";
import { flushSync } from "svelte";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { PresenceDirectory } from "./directory.svelte";

const NOW = 1_800_000_000_000;
const SELF = "member-self";

const row = (id: string, overrides: Partial<MemberPresenceRow> = {}): MemberPresenceRow => ({
  id,
  presenceOverride: null,
  presenceOverrideUntil: null,
  customStatusEmoji: null,
  customStatusText: null,
  customStatusUntil: null,
  inCallSince: null,
  dndCallsRing: true,
  ...overrides,
});

const makeDirectory = (rows: ReadonlyArray<MemberPresenceRow>) => {
  const realtime = $state({
    online: true,
    idle: false,
    onlineIds: [] as string[],
    idleIds: [] as string[],
  });
  const reader: RealtimePresence = {
    get online() {
      return realtime.online;
    },
    get idle() {
      return realtime.idle;
    },
    isOnline: (memberId) => realtime.onlineIds.includes(memberId),
    isIdle: (memberId) => realtime.idleIds.includes(memberId),
  };
  const source = $state({ rows });
  const holder: { directory?: PresenceDirectory } = {};
  const cleanup = $effect.root(() => {
    holder.directory = new PresenceDirectory(reader);
    holder.directory.connect(() => ({ rows: source.rows, selfMemberId: SELF }));
  });
  flushSync();
  if (!holder.directory) throw new Error("Expected a presence directory");

  return { cleanup, directory: holder.directory, realtime, source };
};

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(NOW);
});

afterEach(() => {
  vi.useRealTimers();
});

describe("PresenceDirectory", () => {
  it("combines realtime presence with each member's chosen status", () => {
    const { cleanup, directory, realtime } = makeDirectory([
      row("ada"),
      row("grace"),
      row("alan", { presenceOverride: "dnd" }),
      row("radia", { presenceOverride: "invisible" }),
      row("barbara", { presenceOverride: "idle" }),
    ]);

    realtime.onlineIds = ["ada", "grace", "alan", "radia", "barbara"];
    realtime.idleIds = ["grace"];

    expect(directory.presenceOf("ada")).toBe("online");
    expect(directory.presenceOf("grace")).toBe("idle");
    expect(directory.presenceOf("alan")).toBe("dnd");
    expect(directory.presenceOf("radia")).toBe("offline");
    expect(directory.presenceOf("barbara")).toBe("idle");
    expect(directory.presenceOf("unknown")).toBe("offline");
    expect(directory.isOnline("alan")).toBe(true);
    expect(directory.isOnline("radia")).toBe(false);

    cleanup();
  });

  it("reads the member's own presence from this tab, whatever the wire says", () => {
    const { cleanup, directory, realtime, source } = makeDirectory([row(SELF)]);

    expect(directory.myPresence).toBe("online");

    realtime.idle = true;
    expect(directory.myPresence).toBe("idle");

    source.rows = [row(SELF, { presenceOverride: "invisible" })];
    expect(directory.myPresence).toBe("offline");
    expect(directory.myOverride).toStrictEqual({ override: "invisible", until: null });

    cleanup();
  });

  it("drops a status when its time runs out without a per-second tick", () => {
    const { cleanup, directory, realtime } = makeDirectory([
      row("ada", { presenceOverride: "dnd", presenceOverrideUntil: NOW + 60_000 }),
      row(SELF, { presenceOverride: "dnd", presenceOverrideUntil: NOW + 60_000 }),
    ]);

    realtime.onlineIds = ["ada"];

    expect(directory.presenceOf("ada")).toBe("dnd");
    expect(directory.myOverride).toStrictEqual({ override: "dnd", until: NOW + 60_000 });

    vi.advanceTimersByTime(60_000);
    flushSync();

    expect(directory.presenceOf("ada")).toBe("online");
    expect(directory.myOverride).toBeNull();

    cleanup();
  });

  it("silences alerts during do not disturb and lets calls ring unless turned off", () => {
    const { cleanup, directory, source } = makeDirectory([row(SELF, { presenceOverride: "dnd" })]);

    expect(directory.silencesAlert(false)).toBe(true);
    expect(directory.silencesAlert(true)).toBe(false);
    expect(directory.myDndCallsRing).toBe(true);

    source.rows = [row(SELF, { presenceOverride: "dnd", dndCallsRing: false })];

    expect(directory.silencesAlert(true)).toBe(true);
    expect(directory.myDndCallsRing).toBe(false);

    source.rows = [row(SELF, { presenceOverride: "idle", dndCallsRing: false })];

    expect(directory.silencesAlert(false)).toBe(false);

    cleanup();
  });

  it("knows nothing about statuses once disconnected", () => {
    const holder: { directory?: PresenceDirectory; disconnect?: () => void } = {};
    const reader: RealtimePresence = {
      online: true,
      idle: false,
      isOnline: () => true,
      isIdle: () => false,
    };
    const cleanup = $effect.root(() => {
      holder.directory = new PresenceDirectory(reader);
      holder.disconnect = holder.directory.connect(() => ({
        rows: [row("ada", { presenceOverride: "dnd" })],
        selfMemberId: SELF,
      }));
    });
    flushSync();

    expect(holder.directory?.presenceOf("ada")).toBe("dnd");

    holder.disconnect?.();

    expect(holder.directory?.presenceOf("ada")).toBe("online");
    expect(holder.directory?.myPresence).toBe("offline");

    cleanup();
  });
});
