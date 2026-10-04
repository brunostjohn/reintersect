import type { JoinInviteParties } from "./types";
import { m } from "@reintersect/copy/messages";
import { Option } from "effect";
import { describe, expect, it } from "vitest";
import { INVITER_SLOT, inviteSentenceParts, WORKSPACE_SLOT } from "./inviteSentence";
import {
  JOIN_SLACK_OUTCOME_COPY,
  joinFailureCopy,
  joinInvalidCopy,
  joinRequestFailureLine,
  parseSlackOutcome,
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

describe("parseSlackOutcome", () => {
  it.each(["denied", "failed", "expired"] as const)("accepts %s", (outcome) => {
    expect(parseSlackOutcome(outcome)).toStrictEqual(Option.some(outcome));
  });

  it.each([null, "", "toString", "granted"])("rejects %s", (value) => {
    expect(parseSlackOutcome(value)).toStrictEqual(Option.none());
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

  it("uses the caller's already-connected line", () => {
    expect(line({ _tag: "ConnectAlreadyConnectedError" })).toBe(
      m.connect_join_slack_already_connected(),
    );
  });

  it.each([
    ["SlackOAuthHandoffInvalidError", m.connect_join_slack_session_expired()],
    ["ConnectSlackInstallationRevokedError", m.connect_join_slack_revoked()],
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

describe("JOIN_SLACK_OUTCOME_COPY", () => {
  it("points a timed-out install on the invite page back at Add to Slack", () => {
    expect(JOIN_SLACK_OUTCOME_COPY.expired()).toBe(m.connect_join_slack_expired_retry());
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
