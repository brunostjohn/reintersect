import type {
  DiscordJoinInfo,
  DiscordJoinMatch,
  DiscordJoinPreview,
  DiscordJoinQueryError,
  DiscordJoinSignInProblem,
  DiscordJoinViewInput,
} from "./types";
import { Option } from "effect";
import { describe, expect, it } from "vitest";
import {
  callbackProblemOf,
  claimFailureOf,
  discordJoinView,
  loadFailureOf,
  startFailureOf,
} from "./joinView";

const INVITE: DiscordJoinInfo = {
  active: true,
  workspace: { name: "Acme", logoUrl: Option.none() },
  server: { name: "Acme HQ", iconUrl: Option.none() },
  admin: { name: "Maya", imageUrl: Option.none() },
};

const MATCH: DiscordJoinMatch = {
  _tag: "match",
  person: { displayName: "Jordan", avatarUrl: Option.none() },
  messageCount: 214,
  circles: [{ name: "Engineering", emoji: "🛠️" }],
};

const failure = (_tag: string, fields: { adminName?: string } = {}): DiscordJoinQueryError => ({
  _tag: "EffectQueryFailure",
  failure: { _tag, ...fields },
});

const DEFECT: DiscordJoinQueryError = { _tag: "EffectQueryDefect" };

const input = (overrides: Partial<DiscordJoinViewInput> = {}): DiscordJoinViewInput => ({
  info: { status: "ready", value: INVITE },
  session: "signedOut",
  preview: { status: "pending" },
  callbackProblem: Option.none(),
  start: { pending: false, failure: Option.none() },
  claim: { pending: false, succeeded: false, failure: Option.none() },
  entering: false,
  ...overrides,
});

const signedIn = (preview: DiscordJoinPreview, overrides: Partial<DiscordJoinViewInput> = {}) =>
  input({ session: "signedIn", preview: { status: "ready", value: preview }, ...overrides });

describe("callbackProblemOf", () => {
  it("reads the Discord sign-in error codes", () => {
    expect(callbackProblemOf(null)).toEqual(Option.none());
    expect(callbackProblemOf("waitlist_required")).toEqual(Option.some("waitlistRequired"));
    expect(callbackProblemOf("unverified_discord_email")).toEqual(Option.some("unverifiedEmail"));
    expect(callbackProblemOf("account_not_linked")).toEqual(Option.some("accountNotLinked"));
    expect(callbackProblemOf("email_doesn't_match")).toEqual(Option.some("emailMismatch"));
    expect(callbackProblemOf("account_already_linked_to_different_user")).toEqual(
      Option.some("discordTaken"),
    );
    expect(callbackProblemOf("unable_to_link_account")).toEqual(Option.some("unverifiedEmail"));
    expect(callbackProblemOf("access_denied")).toEqual(Option.some("signInFailed"));
  });
});

describe("failure mapping", () => {
  it("separates a missing link from other load failures", () => {
    expect(loadFailureOf(failure("DiscordJoinNotFoundError"))).toBe("notFound");
    expect(loadFailureOf(failure("DbError"))).toBe("failed");
    expect(loadFailureOf(DEFECT)).toBe("failed");
  });

  it("maps start failures to dead ends or a retry", () => {
    expect(startFailureOf(failure("DiscordJoinNotFoundError"))).toBe("notFound");
    expect(startFailureOf(failure("DiscordJoinLinkOffError"))).toBe("linkOff");
    expect(startFailureOf(failure("BetterAuthClientError"))).toBe("failed");
    expect(startFailureOf(DEFECT)).toBe("failed");
  });

  it("keeps the admin name when the claim is refused", () => {
    expect(claimFailureOf(failure("DiscordJoinNotOnListError", { adminName: "Maya" }))).toEqual({
      kind: "notOnList",
      adminName: "Maya",
    });
    expect(claimFailureOf(failure("DiscordJoinLinkOffError"))).toEqual({ kind: "linkOff" });
    expect(claimFailureOf(failure("DiscordJoinNoDiscordAccountError"))).toEqual({
      kind: "noDiscordAccount",
    });
    expect(claimFailureOf(failure("DiscordJoinNotFoundError"))).toEqual({ kind: "notFound" });
    expect(claimFailureOf(failure("UnpaidError"))).toEqual({ kind: "unpaid" });
    expect(claimFailureOf(failure("InviteError"))).toEqual({ kind: "failed" });
    expect(claimFailureOf(DEFECT)).toEqual({ kind: "failed" });
  });
});

describe("discordJoinView before sign-in", () => {
  it("waits for the link and names a missing or broken one", () => {
    expect(discordJoinView(input({ info: { status: "pending" } }))).toEqual({ kind: "loading" });
    expect(discordJoinView(input({ info: { status: "failed", failure: "notFound" } }))).toEqual({
      kind: "notFound",
    });
    expect(discordJoinView(input({ info: { status: "failed", failure: "failed" } }))).toEqual({
      kind: "loadFailed",
    });
  });

  it("says the link no longer works when it is off", () => {
    const invite = { ...INVITE, active: false };

    expect(
      discordJoinView(input({ info: { status: "ready", value: invite }, session: "signedIn" })),
    ).toEqual({ kind: "linkOff", invite });
  });

  it("asks a signed-out visitor to continue with Discord", () => {
    expect(discordJoinView(input({ callbackProblem: Option.some("waitlistRequired") }))).toEqual({
      kind: "signIn",
      invite: INVITE,
      problem: Option.some("waitlistRequired"),
      remedy: "discord",
      starting: false,
      signedIn: false,
    });
  });

  it("sends a visitor whose Discord sign-in can't finish to the email code path", () => {
    expect(
      discordJoinView(input({ callbackProblem: Option.some("accountNotLinked") })),
    ).toMatchObject({ kind: "signIn", remedy: "emailCode" });
    expect(
      discordJoinView(input({ callbackProblem: Option.some("unverifiedEmail") })),
    ).toMatchObject({
      kind: "signIn",
      problem: Option.some("unverifiedEmail"),
      remedy: "emailCode",
    });
  });

  it("shows a start failure over an older callback error", () => {
    const view = discordJoinView(
      input({
        callbackProblem: Option.some("unverifiedEmail"),
        start: { pending: false, failure: Option.some("failed") },
      }),
    );

    expect(view).toMatchObject({ kind: "signIn", problem: Option.some("startFailed") });
  });

  it("marks the button busy while Discord opens", () => {
    expect(
      discordJoinView(input({ start: { pending: true, failure: Option.none() } })),
    ).toMatchObject({ kind: "signIn", starting: true });
  });

  it("turns a start refusal into the matching dead end", () => {
    expect(
      discordJoinView(input({ start: { pending: false, failure: Option.some("notFound") } })),
    ).toEqual({ kind: "notFound" });
    expect(
      discordJoinView(input({ start: { pending: false, failure: Option.some("linkOff") } })),
    ).toEqual({ kind: "linkOff", invite: INVITE });
  });

  it("waits while the session is unknown", () => {
    expect(discordJoinView(input({ session: "pending" }))).toEqual({ kind: "loading" });
  });
});

describe("discordJoinView after sign-in", () => {
  it("waits for the preview and reports its failures", () => {
    expect(discordJoinView(input({ session: "signedIn" }))).toEqual({ kind: "loading" });
    expect(
      discordJoinView(
        input({ session: "signedIn", preview: { status: "failed", failure: "failed" } }),
      ),
    ).toEqual({ kind: "loadFailed" });
  });

  it("follows each preview outcome", () => {
    expect(discordJoinView(signedIn({ _tag: "noDiscordAccount" }))).toMatchObject({
      kind: "signIn",
      signedIn: true,
    });
    expect(discordJoinView(signedIn({ _tag: "notOnList", adminName: "Maya" }))).toEqual({
      kind: "notOnList",
      invite: INVITE,
      adminName: "Maya",
    });
    expect(
      discordJoinView(signedIn({ _tag: "alreadyMember", organizationId: "org-1", slug: "acme" })),
    ).toEqual({ kind: "entering" });
    expect(discordJoinView(signedIn({ _tag: "linkOff" }))).toEqual({
      kind: "linkOff",
      invite: INVITE,
    });
    expect(discordJoinView(signedIn(MATCH))).toEqual({
      kind: "match",
      invite: INVITE,
      match: MATCH,
      claiming: false,
      failure: Option.none(),
    });
  });

  it("keeps the match on screen while claiming and after a recoverable failure", () => {
    expect(
      discordJoinView(
        signedIn(MATCH, { claim: { pending: true, succeeded: false, failure: Option.none() } }),
      ),
    ).toMatchObject({ kind: "match", claiming: true });
    expect(
      discordJoinView(
        signedIn(MATCH, {
          claim: { pending: false, succeeded: false, failure: Option.some({ kind: "unpaid" }) },
        }),
      ),
    ).toMatchObject({ kind: "match", failure: Option.some("unpaid") });
  });

  it("moves to the matching state when the claim is refused", () => {
    const refused = (claimFailure: DiscordJoinViewInput["claim"]["failure"]) =>
      discordJoinView(
        signedIn(MATCH, { claim: { pending: false, succeeded: false, failure: claimFailure } }),
      );

    expect(refused(Option.some({ kind: "notOnList", adminName: "Maya" }))).toEqual({
      kind: "notOnList",
      invite: INVITE,
      adminName: "Maya",
    });
    expect(refused(Option.some({ kind: "linkOff" }))).toEqual({ kind: "linkOff", invite: INVITE });
    expect(refused(Option.some({ kind: "notFound" }))).toEqual({ kind: "notFound" });
    expect(refused(Option.some({ kind: "noDiscordAccount" }))).toMatchObject({ kind: "signIn" });
  });

  it("enters the workspace once the claim lands", () => {
    expect(
      discordJoinView(
        signedIn(MATCH, { claim: { pending: false, succeeded: true, failure: Option.none() } }),
      ),
    ).toEqual({ kind: "entering" });
  });
});

describe("discordJoinView for a workspace member", () => {
  const NO_DISCORD: DiscordJoinPreview = {
    _tag: "memberNoDiscord",
    organizationId: "org-1",
    slug: "acme",
  };

  const MEMBER_MATCH: DiscordJoinPreview = {
    ...MATCH,
    _tag: "memberMatch",
    organizationId: "org-1",
    slug: "acme",
  };

  it("asks a member without Discord to link it", () => {
    expect(discordJoinView(signedIn(NO_DISCORD))).toEqual({
      kind: "memberNoDiscord",
      invite: INVITE,
      organizationId: "org-1",
      problem: Option.none(),
      remedy: "discord",
      linking: false,
    });
  });

  it("shows why linking failed and marks the button busy while Discord opens", () => {
    expect(
      discordJoinView(signedIn(NO_DISCORD, { callbackProblem: Option.some("discordTaken") })),
    ).toMatchObject({ kind: "memberNoDiscord", problem: Option.some("discordTaken") });
    expect(
      discordJoinView(
        signedIn(NO_DISCORD, { start: { pending: true, failure: Option.some("failed") } }),
      ),
    ).toMatchObject({
      kind: "memberNoDiscord",
      linking: true,
      problem: Option.some("startFailed"),
    });
  });

  it("offers a member their waiting messages", () => {
    expect(discordJoinView(signedIn(MEMBER_MATCH))).toEqual({
      kind: "memberMatch",
      invite: INVITE,
      match: MEMBER_MATCH,
      organizationId: "org-1",
      claiming: false,
      failure: Option.none(),
    });
    expect(
      discordJoinView(
        signedIn(MEMBER_MATCH, {
          claim: { pending: false, succeeded: false, failure: Option.some({ kind: "failed" }) },
        }),
      ),
    ).toMatchObject({ kind: "memberMatch", failure: Option.some("failed") });
  });

  it("sends a member with nothing to bring straight to the workspace", () => {
    const nothing = { ...MEMBER_MATCH, messageCount: 0 };

    expect(discordJoinView(signedIn(nothing))).toEqual({
      kind: "memberNothingWaiting",
      invite: INVITE,
      match: nothing,
      organizationId: "org-1",
      opening: false,
    });
    expect(
      discordJoinView(
        signedIn(nothing, { claim: { pending: true, succeeded: false, failure: Option.none() } }),
      ),
    ).toMatchObject({ kind: "memberNothingWaiting", opening: true });
  });

  it("enters the workspace once the member heads there", () => {
    expect(discordJoinView(signedIn(NO_DISCORD, { entering: true }))).toEqual({
      kind: "entering",
    });
  });

  it("leads with another account when Discord belongs to someone else", () => {
    const remedyFor = (problem: DiscordJoinSignInProblem) =>
      discordJoinView(signedIn(NO_DISCORD, { callbackProblem: Option.some(problem) }));

    expect(remedyFor("discordTaken")).toMatchObject({ remedy: "differentAccount" });
    expect(remedyFor("emailMismatch")).toMatchObject({ remedy: "differentAccount" });
    expect(remedyFor("signInFailed")).toMatchObject({ remedy: "discord" });
    expect(
      discordJoinView(
        signedIn({ _tag: "noDiscordAccount" }, { callbackProblem: Option.some("emailMismatch") }),
      ),
    ).toMatchObject({ kind: "signIn", remedy: "differentAccount" });
  });

  it("asks a signed-in member to verify Discord and link again", () => {
    expect(
      discordJoinView(signedIn(NO_DISCORD, { callbackProblem: Option.some("unverifiedEmail") })),
    ).toMatchObject({ problem: Option.some("linkUnverified"), remedy: "discord" });
  });
});
