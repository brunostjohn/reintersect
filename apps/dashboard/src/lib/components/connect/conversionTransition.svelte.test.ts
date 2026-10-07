import type { ConnectPeerState } from "@reintersect/connect-svelte/connectIdentity";
import type { ConversionOwnPeer } from "./types";
import { flushSync } from "svelte";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useConversionTransition } from "./conversionTransition.svelte";

const { FakeQuery, FakePermissions } = vi.hoisted(() => {
  class Query {
    current = $state.raw<ConversionOwnPeer | undefined>(undefined);
  }

  class Permissions {
    role = $state<string | undefined>(undefined);

    hasRole = (roles: ReadonlyArray<string>) =>
      this.role !== undefined && roles.includes(this.role);
  }

  return { FakeQuery: Query, FakePermissions: Permissions };
});

vi.mock("$lib/components/zero", () => ({ useZeroQuery: () => query }));
vi.mock("$lib/hooks", () => ({ useOrgPermissions: () => permissions }));
vi.mock("@reintersect/zero", () => ({ queries: { connect: { forCircle: vi.fn() } } }));

const query = new FakeQuery();
const permissions = new FakePermissions();

const HOUR_MS = 3_600_000;
const DAY_MS = 24 * HOUR_MS;
const NOW = Date.UTC(2026, 9, 1, 9);

const peerState = (
  overrides: Pick<ConnectPeerState, "id" | "role"> & Partial<ConnectPeerState>,
): ConnectPeerState => ({
  kind: "reintersect",
  status: "active",
  statusReason: null,
  displayName: overrides.id,
  avatarUrl: null,
  organizationId: null,
  disconnectedAt: null,
  updatedAt: 1,
  ...overrides,
});

const convertedCopy = (remaining: number): ConversionOwnPeer => {
  const own = peerState({ id: "copy", role: "peer" });

  return {
    ...own,
    connection: { peers: [peerState({ id: "host", role: "host" }), own] },
    transitionEndsAt: NOW + remaining,
    convertedFromPeer: {
      kind: "slack",
      displayName: "Rocicorp",
      chatChannelName: "launch-planning",
      chatChannelKind: "text",
    },
  };
};

const readTransition = () => {
  const holder: { transition?: ReturnType<typeof useConversionTransition> } = {};
  const cleanup = $effect.root(() => {
    holder.transition = useConversionTransition(() => "team-1");
  });

  if (holder.transition === undefined) throw new Error("transition was not created");

  flushSync();

  return { transition: holder.transition, cleanup };
};

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(NOW);
});

afterEach(() => {
  vi.useRealTimers();
  query.current = undefined;
  permissions.role = undefined;
});

describe("useConversionTransition", () => {
  it("shows a workspace owner the choice with its phase", () => {
    query.current = convertedCopy(20 * DAY_MS);
    permissions.role = "owner";

    const { transition, cleanup } = readTransition();

    expect(transition.current).toMatchObject({
      peerId: "copy",
      endsAt: NOW + 20 * DAY_MS,
      phase: "open",
    });
    cleanup();
  });

  it("shows workspace admins the choice too", () => {
    query.current = convertedCopy(3 * DAY_MS);
    permissions.role = "admin";

    const { transition, cleanup } = readTransition();

    expect(transition.current?.phase).toBe("soon");
    cleanup();
  });

  it("shows members nothing", () => {
    query.current = convertedCopy(20 * DAY_MS);
    permissions.role = "member";

    const { transition, cleanup } = readTransition();

    expect(transition.current).toBeUndefined();
    cleanup();
  });

  it("shows nothing while the role is still loading", () => {
    query.current = convertedCopy(20 * DAY_MS);

    const { transition, cleanup } = readTransition();

    expect(transition.current).toBeUndefined();
    cleanup();
  });

  it("moves into the last week without a reload", () => {
    query.current = convertedCopy(7 * DAY_MS + HOUR_MS);
    permissions.role = "owner";

    const { transition, cleanup } = readTransition();

    expect(transition.current?.phase).toBe("open");

    vi.advanceTimersByTime(HOUR_MS);
    flushSync();

    expect(transition.current?.phase).toBe("soon");
    cleanup();
  });

  it("hides once the deadline passes", () => {
    query.current = convertedCopy(30 * 60_000);
    permissions.role = "owner";

    const { transition, cleanup } = readTransition();

    expect(transition.current?.phase).toBe("lastDay");

    vi.advanceTimersByTime(30 * 60_000);
    flushSync();

    expect(transition.current).toBeUndefined();
    cleanup();
  });

  it("hides as soon as Zero clears the transition", () => {
    query.current = convertedCopy(20 * DAY_MS);
    permissions.role = "owner";

    const { transition, cleanup } = readTransition();

    query.current = { ...convertedCopy(20 * DAY_MS), transitionEndsAt: null };

    expect(transition.current).toBeUndefined();
    cleanup();
  });
});
