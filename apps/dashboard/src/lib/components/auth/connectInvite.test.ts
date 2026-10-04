import type { AuthGuardData } from "$lib/components/authGuard/types";
import { Option } from "effect";
import { describe, expect, it, vi } from "vitest";
import { connectInviteDestination, connectInviteFromUrl } from "$lib/components/auth/connectInvite";

vi.mock("$app/navigation", () => ({ goto: vi.fn() }));

vi.mock("$app/paths", () => ({ resolve: (path: string) => path }));

const named = { id: "user-1", firstName: "Alex", lastName: "Doe" };

describe("connectInviteFromUrl", () => {
  it("reads the connectInvite parameter", () => {
    expect(connectInviteFromUrl(new URL("https://app.test/auth?connectInvite=abc"))).toEqual(
      Option.some("abc"),
    );
  });

  it("ignores a missing, empty or oversized token", () => {
    expect(connectInviteFromUrl(new URL("https://app.test/auth"))).toEqual(Option.none());
    expect(connectInviteFromUrl(new URL("https://app.test/auth?connectInvite="))).toEqual(
      Option.none(),
    );
    expect(
      connectInviteFromUrl(new URL(`https://app.test/auth?connectInvite=${"a".repeat(129)}`)),
    ).toEqual(Option.none());
  });
});

describe("connectInviteDestination", () => {
  it.each<[string, AuthGuardData | undefined, string]>([
    ["signed out", undefined, "sign_in"],
    ["signed out with an empty payload", {}, "sign_in"],
    ["a new person without a name", { user: { id: "user-1", firstName: null } }, "profile"],
    ["a named person without a workspace", { user: named, hasOrganizations: false }, "workspace"],
    ["a member of the active workspace", { user: named, member: { id: "member-1" } }, "join"],
    [
      "a person with workspaces but none active",
      { user: named, hasOrganizations: true },
      "pick_org",
    ],
  ])("routes %s", (_, data, destination) => {
    expect(connectInviteDestination(data)).toBe(destination);
  });
});
