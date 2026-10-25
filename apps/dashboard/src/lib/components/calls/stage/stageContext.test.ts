import type { CallRoomView } from "$lib/components/calls/room/types";
import type { CallEcho, CallLiveItem, CallParticipantView } from "$lib/components/calls/types";
import { describe, expect, it, vi } from "vitest";
import {
  reassignTargetsOf,
  seenInContext,
  stageContextArgs,
  unseenInContext,
  viewerMemberIdOf,
} from "./stageContext";

const person = (identity: string, name: string, kind: CallParticipantView["kind"]) =>
  ({ identity, name, kind }) as CallParticipantView;

const echo = (id: string) => ({ id }) as CallEcho;

const item = (id: string, status: CallLiveItem["status"] = "open") =>
  ({ id, status }) as CallLiveItem;

describe("reassignTargetsOf", () => {
  it("offers the members and guests in the room, never the agent", () => {
    expect(
      reassignTargetsOf([
        person("member:m1", "Bruno", "member"),
        person("agent:listener", "Reintersect", "agent"),
        person("guest:p2", "Priya", "guest"),
      ]),
    ).toEqual([
      { identity: "member:m1", name: "Bruno" },
      { identity: "guest:p2", name: "Priya" },
    ]);
  });
});

describe("viewerMemberIdOf", () => {
  it("reads the member id and has none for a guest", () => {
    expect(viewerMemberIdOf("member:m1")).toBe("m1");
    expect(viewerMemberIdOf("guest:p2")).toBeNull();
  });
});

describe("stageContextArgs", () => {
  it("hands the tab the room's items, topics revision, viewer and actions", async () => {
    const dismissItem = vi.fn(async () => undefined);
    const reassignItem = vi.fn(async () => undefined);
    const doItItem = vi.fn(async () => "started" as const);
    const items = [item("call_ask_3")];
    const room = {
      agenda: null,
      doIts: [],
      items,
      topics: { revision: 4, topics: ["pricing"] },
      local: { identity: "member:m1" },
      participants: [person("member:m1", "Bruno", "member")],
      dismissItem,
      reassignItem,
    } as unknown as CallRoomView;

    const args = stageContextArgs({
      args: { memberIds: ["m1"], echoes: [], agenda: null },
      room,
      live: { doItBlocked: false, doItItem },
    });

    expect(args).toMatchObject({
      memberIds: ["m1"],
      items,
      topicsRevision: 4,
      viewerMemberId: "m1",
      reassignTargets: [{ identity: "member:m1", name: "Bruno" }],
      doItBlocked: false,
      doItItem,
    });

    await args.dismissItem?.("call_ask_3");
    await args.reassignItem?.("call_ask_3", "member:m1");

    expect(dismissItem).toHaveBeenCalledWith("call_ask_3");
    expect(reassignItem).toHaveBeenCalledWith("call_ask_3", "member:m1");
  });

  it("has no topics revision before the room hears one", () => {
    const room = {
      agenda: null,
      doIts: [],
      items: [],
      topics: null,
      local: { identity: "guest:p2" },
      participants: [],
    } as unknown as CallRoomView;

    expect(
      stageContextArgs({ args: { memberIds: [], echoes: [], agenda: null }, room, live: {} }),
    ).toMatchObject({ topicsRevision: null, viewerMemberId: null });
  });
});

describe("unseenInContext", () => {
  it("counts new echoes and new open items since the tab was last seen", () => {
    const seen = seenInContext({ echoes: [echo("e1")], items: [item("i1")] });
    const later = {
      echoes: [echo("e2"), echo("e1")],
      items: [item("i1"), item("i2"), item("i3", "dismissed")],
    };

    expect(unseenInContext(later, seen)).toBe(2);
    expect(unseenInContext(later, seenInContext(later))).toBe(0);
  });

  it("counts an ask once when its echo and its item share an id", () => {
    const feed = { echoes: [echo("ask-1")], items: [item("ask-1")] };

    expect(unseenInContext(feed, new Set())).toBe(1);
  });
});
