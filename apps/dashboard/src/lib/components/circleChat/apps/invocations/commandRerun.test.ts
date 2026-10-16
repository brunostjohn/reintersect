import type { AppInvocationRow } from "./types";
import { describe, expect, it, vi } from "vitest";
import {
  canRerun,
  commandSurfaceOf,
  registerCommandComposer,
  rerunAppCommand,
} from "./commandRerun";

const failed = (overrides: Partial<AppInvocationRow> = {}): AppInvocationRow => ({
  id: "invocation-1",
  kind: "Command",
  name: "deploy",
  installId: "install-1",
  teamId: "circle-1",
  postId: null,
  options: { service: "api", notify: { kind: "member", memberId: "member-2", name: "Ada" } },
  status: "Failed",
  createdAt: 0,
  ...overrides,
});

describe("commandSurfaceOf", () => {
  it("maps the composer's insert target to the run surface", () => {
    expect(commandSurfaceOf({ kind: "circle", circleId: "circle-1" })).toEqual({
      kind: "circle",
      circleId: "circle-1",
      conversationId: null,
    });
    expect(commandSurfaceOf({ kind: "message", memberId: "member-2" })).toEqual({
      kind: "dm",
      partnerMemberId: "member-2",
    });
  });
});

describe("rerunAppCommand", () => {
  it("restores the same options in the composer the command ran from", () => {
    const chat = vi.fn();
    const pane = vi.fn();
    const releaseChat = registerCommandComposer(
      commandSurfaceOf({ kind: "circle", circleId: "circle-1" }),
      chat,
    );
    const releasePane = registerCommandComposer(
      commandSurfaceOf({ kind: "circle", circleId: "circle-1", conversationId: "post-1" }),
      pane,
    );

    expect(rerunAppCommand(failed({ postId: "post-1" }))).toBe(true);
    expect(pane).toHaveBeenCalledWith({
      installId: "install-1",
      command: "deploy",
      options: { service: "api", notify: { kind: "member", memberId: "member-2", name: "Ada" } },
    });

    releasePane();

    expect(rerunAppCommand(failed({ postId: "post-1" }))).toBe(true);
    expect(chat).toHaveBeenCalledTimes(1);

    releaseChat();

    expect(rerunAppCommand(failed())).toBe(false);
  });

  it("offers Run again only for commands with readable options", () => {
    expect(canRerun(failed())).toBe(true);
    expect(canRerun(failed({ kind: "MessageAction" }))).toBe(false);
    expect(canRerun(failed({ options: { service: { nested: true } } }))).toBe(false);
  });
});
