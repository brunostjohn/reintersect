import type { JoinInviteParties } from "./types";
import { m } from "@reintersect/copy/messages";
import { Option } from "effect";
import { describe, expect, it } from "vitest";
import { INVITER_SLOT, inviteSentenceParts, WORKSPACE_SLOT } from "./inviteSentence";
import {
  JOIN_DISCORD_OUTCOME_COPY,
  JOIN_SLACK_OUTCOME_COPY,
  joinBeginFailureLine,
  joinChatProviders,
  joinFailureCopy,
  joinIntro,
  joinInvalidCopy,
  joinRequestFailureLine,
  parseChatOutcome,
} from "./joinCopy";
import { JoinRequestError } from "./joinRequests";

const PARTIES: JoinInviteParties = {
  connectionId: "connection-1",
  hostOrganizationId: "org-1",
  hostWorkspaceName: "Northwind",
  hostWorkspaceLogoUrl: null,
  invitedBy: { id: "member-1", name: "Mara Quinn", avatarUrl: null },
};

const ANONYMOUS_PARTIES: JoinInviteParties = { ...PARTIES, invitedBy: null };

const SLOTS = { inviter: INVITER_SLOT, workspace: WORKSPACE_SLOT, count: 14 };

const slotKinds = (sentence: string) =>
  inviteSentenceParts(sentence)
    .filter((part) => part.kind !== "text")
    .map((part) => part.kind);

const line = (failure: { readonly _tag: string; readonly reason?: string }) =>
  joinFailureCopy({
    failure,
    fallback: m.connect_join_picker_choose_failed,
    alreadyConnected: m.connect_join_slack_already_connected,
  });

describe("parseChatOutcome", () => {
  it.each(["denied", "failed", "expired"] as const)("accepts %s", (outcome) => {
    expect(parseChatOutcome(outcome)).toStrictEqual(Option.some(outcome));
  });

  it.each([null, "", "toString", "granted"])("rejects %s", (value) => {
    expect(parseChatOutcome(value)).toStrictEqual(Option.none());
  });
});

describe("joinChatProviders", () => {
  it("lists the chat paths the invite offers, Slack first", () => {
    expect(joinChatProviders(["reintersect", "discord", "slack"])).toStrictEqual([
      "slack",
      "discord",
    ]);
    expect(joinChatProviders(["slack", "reintersect"])).toStrictEqual(["slack"]);
  });
});

describe("joinIntro", () => {
  it.each([
    [["slack", "reintersect"], m.connect_join_intro()],
    [["slack"], m.connect_join_intro_slack_only()],
    [["slack", "discord", "reintersect"], m.connect_join_intro_chat()],
    [["slack", "discord"], m.connect_join_intro_chat_only()],
    [["discord", "reintersect"], m.connect_discord_join_intro()],
    [["discord"], m.connect_discord_join_intro_only()],
  ] as const)("names the tools %j offers", (paths, expected) => {
    expect(joinIntro(paths)).toBe(expected);
  });
});

describe("joinFailureCopy", () => {
  it.each([
    ["expired", m.connect_join_invalid_expired()],
    ["consumed", m.connect_join_invalid_consumed()],
    ["revoked", m.connect_join_invalid_revoked()],
    ["unknown", m.connect_join_invalid_unknown()],
  ])("maps the %s invite reason to its line", (reason, expected) => {
    expect(line({ _tag: "ConnectInviteInvalidError", reason })).toBe(expected);
  });

  it.each([
    ["not_found", m.connect_join_channel_not_found()],
    ["archived", m.connect_join_channel_archived()],
    ["connected_elsewhere", m.connect_join_channel_connected_elsewhere()],
    ["not_in_channel", m.connect_join_channel_needs_invite()],
    ["private_not_joined", m.connect_join_channel_needs_invite()],
  ])("maps the %s channel reason", (reason, expected) => {
    expect(line({ _tag: "ConnectSlackChannelUnavailableError", reason })).toBe(expected);
  });

  it.each([
    ["not_found", m.connect_discord_join_channel_not_found()],
    ["missing_permissions", m.connect_discord_join_channel_missing_permissions()],
    ["tag_required", m.connect_discord_join_channel_tag_required()],
    ["webhook_limit", m.connect_discord_join_channel_webhook_limit()],
    ["connected_elsewhere", m.connect_join_channel_connected_elsewhere()],
  ])("maps the %s Discord channel reason", (reason, expected) => {
    expect(line({ _tag: "ConnectDiscordChannelUnavailableError", reason })).toBe(expected);
  });

  it("uses the caller's already-connected line", () => {
    expect(line({ _tag: "ConnectAlreadyConnectedError" })).toBe(
      m.connect_join_slack_already_connected(),
    );
  });

  it.each([
    ["SlackOAuthHandoffInvalidError", m.connect_join_slack_session_expired()],
    ["ConnectSlackInstallationRevokedError", m.connect_join_slack_revoked()],
    ["ConnectDiscordInstallationRevokedError", m.connect_discord_join_revoked()],
    ["AlreadyExistsException", m.connect_join_reintersect_name_taken()],
    ["RateLimitError", m.connect_join_rate_limited()],
  ])("maps %s", (tag, expected) => {
    expect(line({ _tag: tag })).toBe(expected);
  });

  it("falls back for unknown tags without leaking them", () => {
    expect(line({ _tag: "DbError" })).toBe(m.connect_join_picker_choose_failed());
  });
});

describe("joinRequestFailureLine", () => {
  const requestLine = (error: unknown) =>
    joinRequestFailureLine({
      error,
      fallback: m.connect_join_begin_failed,
      alreadyConnected: m.connect_join_slack_already_connected,
    });

  it("reads the backend's tagged failure", () => {
    expect(
      requestLine(
        new JoinRequestError({
          status: 409,
          failure: { _tag: "ConnectAlreadyConnectedError" },
        }),
      ),
    ).toBe(m.connect_join_slack_already_connected());
    expect(
      requestLine(
        new JoinRequestError({
          status: 404,
          failure: { _tag: "ConnectInviteInvalidError", reason: "expired" },
        }),
      ),
    ).toBe(m.connect_join_invalid_expired());
  });

  it("falls back for a body it can't read, a network error or a timeout", () => {
    expect(requestLine(new JoinRequestError({ status: 502, failure: null }))).toBe(
      m.connect_join_begin_failed(),
    );
    expect(requestLine(new Error("Failed to fetch"))).toBe(m.connect_join_begin_failed());
    expect(requestLine(undefined)).toBe(m.connect_join_begin_failed());
  });
});

describe("joinBeginFailureLine", () => {
  const disabled = new JoinRequestError({ status: 403, failure: { _tag: "ConnectDisabledError" } });
  const connected = new JoinRequestError({
    status: 409,
    failure: { _tag: "ConnectAlreadyConnectedError" },
  });

  it("says Discord isn't available when the backend turned the path off", () => {
    expect(joinBeginFailureLine({ provider: "discord", error: disabled })).toBe(
      m.connect_discord_join_unavailable(),
    );
  });

  it("uses the Discord lines for other Discord failures", () => {
    expect(joinBeginFailureLine({ provider: "discord", error: connected })).toBe(
      m.connect_discord_join_already_connected(),
    );
    expect(joinBeginFailureLine({ provider: "discord", error: new Error("Failed to fetch") })).toBe(
      m.connect_discord_join_begin_failed(),
    );
  });

  it("uses the Slack lines for Slack failures", () => {
    expect(joinBeginFailureLine({ provider: "slack", error: connected })).toBe(
      m.connect_join_slack_already_connected(),
    );
    expect(joinBeginFailureLine({ provider: "slack", error: disabled })).toBe(
      m.connect_join_begin_failed(),
    );
  });
});

describe("JOIN_SLACK_OUTCOME_COPY", () => {
  it("points a timed-out install on the invite page back at Add to Slack", () => {
    expect(JOIN_SLACK_OUTCOME_COPY.expired()).toBe(m.connect_join_slack_expired_retry());
  });
});

describe("JOIN_DISCORD_OUTCOME_COPY", () => {
  it.each([
    ["denied", m.connect_discord_join_denied()],
    ["failed", m.connect_discord_join_failed()],
    ["expired", m.connect_discord_join_expired_retry()],
  ] as const)("explains a %s Discord install", (outcome, expected) => {
    expect(JOIN_DISCORD_OUTCOME_COPY[outcome]()).toBe(expected);
  });
});

describe("joinInvalidCopy", () => {
  it("explains an unknown link without naming anyone", () => {
    expect(joinInvalidCopy({ reason: "unknown" })).toStrictEqual({
      title: m.connect_join_invalid_unknown_title(),
      body: m.connect_join_invalid_unknown_body(),
      parties: undefined,
    });
  });

  it.each([
    ["expired", m.connect_join_invalid_expired_title(), m.connect_join_invalid_expired_body(SLOTS)],
    [
      "consumed",
      m.connect_join_invalid_consumed_title(),
      m.connect_join_invalid_consumed_body(SLOTS),
    ],
    ["revoked", m.connect_join_invalid_revoked_title(), m.connect_join_invalid_revoked_body(SLOTS)],
  ] as const)("names the inviter and the workspace on a %s invite", (reason, title, body) => {
    const copy = joinInvalidCopy({ reason, parties: PARTIES });

    expect(copy).toStrictEqual({ title, body, parties: PARTIES });
    expect(slotKinds(copy.body)).toContain("inviter");
    expect(slotKinds(copy.body)).toContain("workspace");
  });

  it.each([
    ["expired", m.connect_join_invalid_expired_body_no_inviter(SLOTS)],
    ["consumed", m.connect_join_invalid_consumed_body_no_inviter(SLOTS)],
    ["revoked", m.connect_join_invalid_revoked_body_no_inviter(SLOTS)],
  ] as const)("names only the workspace on a %s invite nobody sent", (reason, body) => {
    const copy = joinInvalidCopy({ reason, parties: ANONYMOUS_PARTIES });

    expect(copy.body).toBe(body);
    expect(slotKinds(copy.body)).toStrictEqual(["workspace"]);
  });

  it("says how long invite links last", () => {
    expect(joinInvalidCopy({ reason: "expired", parties: PARTIES }).body).toContain("14 days");
  });
});
