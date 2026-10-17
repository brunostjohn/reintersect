/// <reference types="jest" />

// biome-ignore-all lint/correctness/noUndeclaredVariables: the jest object is injected by the jest-expo runtime (typed via the reference above)

import type { MemberPresenceRow, RealtimePresence } from "./types";
import { m } from "@reintersect/copy/messages";
import { PresenceDirectory } from "./directory";

jest.mock("@reintersect/effect/schema", () =>
  jest.requireActual("../../../../packages/effect/src/schema/memberStatus"),
);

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

const makeRealtime = () => {
  const listeners = new Set<() => void>();
  const state = {
    online: true,
    idle: false,
    onlineIds: [] as string[],
    idleIds: [] as string[],
  };
  const realtime: RealtimePresence = {
    get online() {
      return state.online;
    },
    get idle() {
      return state.idle;
    },
    isOnline: (memberId) => state.onlineIds.includes(memberId),
    isIdle: (memberId) => state.idleIds.includes(memberId),
    subscribe: (listener) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  };
  const update = (next: Partial<typeof state>) => {
    Object.assign(state, next);
    for (const listener of listeners) listener();
  };

  return { listeners, realtime, update };
};

const makeDirectory = (rows: ReadonlyArray<MemberPresenceRow>) => {
  const realtime = makeRealtime();
  const directory = new PresenceDirectory();

  directory.attachRealtime(realtime.realtime);
  directory.setRows({ rows, selfMemberId: SELF });

  return { directory, realtime };
};

beforeEach(() => {
  jest.useFakeTimers();
  jest.setSystemTime(NOW);
});

afterEach(() => {
  jest.useRealTimers();
});

describe("PresenceDirectory", () => {
  it("combines realtime presence with each member's chosen status", () => {
    const { directory, realtime } = makeDirectory([
      row("ada"),
      row("grace"),
      row("alan", { presenceOverride: "dnd" }),
      row("radia", { presenceOverride: "invisible" }),
      row("barbara", { presenceOverride: "idle" }),
    ]);

    realtime.update({
      onlineIds: ["ada", "grace", "alan", "radia", "barbara"],
      idleIds: ["grace"],
    });

    expect(directory.presenceOf("ada")).toBe("online");
    expect(directory.presenceOf("grace")).toBe("idle");
    expect(directory.presenceOf("alan")).toBe("dnd");
    expect(directory.presenceOf("radia")).toBe("offline");
    expect(directory.presenceOf("barbara")).toBe("idle");
    expect(directory.presenceOf("unknown")).toBe("offline");
    expect(directory.isOnline("alan")).toBe(true);
    expect(directory.isOnline("radia")).toBe(false);

    directory.dispose();
  });

  it("never shows a member who appears offline as anything but offline", () => {
    const { directory, realtime } = makeDirectory([
      row("radia", { presenceOverride: "invisible" }),
      row(SELF, { presenceOverride: "invisible" }),
    ]);

    realtime.update({ onlineIds: ["radia", SELF], idleIds: ["radia"] });

    expect(directory.stateOf("radia").presence).toBe("offline");
    expect(directory.myPresence).toBe("offline");
    expect(directory.myState.presence).toBe("offline");

    directory.dispose();
  });

  it("reads the member's own presence from this device, whatever the wire says", () => {
    const { directory, realtime } = makeDirectory([row(SELF)]);

    expect(directory.myPresence).toBe("online");

    realtime.update({ idle: true });
    expect(directory.myPresence).toBe("idle");

    realtime.update({ online: false, idle: false, onlineIds: [SELF] });
    expect(directory.myPresence).toBe("offline");

    directory.setRows({ rows: [row(SELF, { presenceOverride: "invisible" })], selfMemberId: SELF });
    expect(directory.myOverride).toStrictEqual({ override: "invisible", until: null });

    directory.dispose();
  });

  it("drops an override and a status when their time runs out without a per-second tick", () => {
    const { directory, realtime } = makeDirectory([
      row("ada", {
        presenceOverride: "dnd",
        presenceOverrideUntil: NOW + 60_000,
        customStatusEmoji: "🌴",
        customStatusText: "On holiday",
        customStatusUntil: NOW + 120_000,
      }),
      row(SELF, { presenceOverride: "dnd", presenceOverrideUntil: NOW + 60_000 }),
    ]);
    const listener = jest.fn();
    directory.subscribe(listener);

    realtime.update({ onlineIds: ["ada"] });
    listener.mockClear();

    expect(directory.presenceOf("ada")).toBe("dnd");
    expect(directory.stateOf("ada").status).toStrictEqual({
      emoji: "🌴",
      text: "On holiday",
      until: NOW + 120_000,
    });
    expect(directory.myOverride).toStrictEqual({ override: "dnd", until: NOW + 60_000 });

    jest.advanceTimersByTime(60_000);

    expect(listener).toHaveBeenCalledTimes(1);
    expect(directory.presenceOf("ada")).toBe("online");
    expect(directory.myOverride).toBeNull();
    expect(directory.stateOf("ada").status).not.toBeNull();

    jest.advanceTimersByTime(60_000);

    expect(directory.stateOf("ada").status).toBeNull();

    directory.dispose();
  });

  it("shows an ongoing call as in a meeting ahead of a custom status", () => {
    const { directory } = makeDirectory([
      row("ada", { customStatusEmoji: "🌴", customStatusText: "On holiday", inCallSince: NOW }),
    ]);

    expect(directory.stateOf("ada")).toMatchObject({
      inMeeting: true,
      status: { emoji: "📅", text: m.member_status_in_meeting(), until: null },
    });

    directory.dispose();
  });

  it("keeps a member's state object stable until something about that member changes", () => {
    const { directory, realtime } = makeDirectory([row("ada"), row("grace")]);

    realtime.update({ onlineIds: ["ada"] });
    const first = directory.stateOf("ada");

    realtime.update({ onlineIds: ["ada", "grace"] });
    expect(directory.stateOf("ada")).toBe(first);

    directory.setRows({ rows: [row("ada"), row("grace")], selfMemberId: SELF });
    expect(directory.stateOf("ada")).toBe(first);

    realtime.update({ idleIds: ["ada"] });
    expect(directory.stateOf("ada")).not.toBe(first);
    expect(directory.stateOf("ada").presence).toBe("idle");

    directory.dispose();
  });

  it("hands out a fresh reader only after a change", () => {
    const { directory, realtime } = makeDirectory([row("ada")]);
    const { reader } = directory;

    expect(directory.reader).toBe(reader);

    realtime.update({ onlineIds: ["ada"] });

    expect(directory.reader).not.toBe(reader);
    expect(directory.reader.presenceOf("ada")).toBe("online");

    directory.dispose();
  });

  it("silences alerts during do not disturb and lets calls ring unless turned off", () => {
    const { directory } = makeDirectory([row(SELF, { presenceOverride: "dnd" })]);

    expect(directory.silencesAlert(false)).toBe(true);
    expect(directory.silencesAlert(true)).toBe(false);
    expect(directory.myDndCallsRing).toBe(true);

    directory.setRows({
      rows: [row(SELF, { presenceOverride: "dnd", dndCallsRing: false })],
      selfMemberId: SELF,
    });

    expect(directory.silencesAlert(true)).toBe(true);
    expect(directory.myDndCallsRing).toBe(false);
    expect(directory.myState.dndCallsRing).toBe(false);

    directory.setRows({
      rows: [row(SELF, { presenceOverride: "idle", dndCallsRing: false })],
      selfMemberId: SELF,
    });

    expect(directory.silencesAlert(false)).toBe(false);

    directory.dispose();
  });

  it("knows nothing about anyone once the realtime source detaches", () => {
    const { directory, realtime } = makeDirectory([row("ada"), row(SELF)]);

    realtime.update({ onlineIds: ["ada"] });
    expect(directory.presenceOf("ada")).toBe("online");

    directory.dispose();

    expect(realtime.listeners.size).toBe(0);
    expect(directory.presenceOf("ada")).toBe("offline");
    expect(directory.myPresence).toBe("offline");
  });
});
