/// <reference types="jest" />
// biome-ignore-all lint/correctness/noUndeclaredVariables: Jest provides its globals in this test environment.

import type { ConnectPeerState } from "@reintersect/connect-svelte/connectIdentity";
import type { ConversionOwnPeer, ConversionSourcePeer } from "./types";
import { m } from "@reintersect/copy/messages";
import { Option } from "effect";
import {
  conversionChoiceFailureLine,
  conversionDeadlineLabel,
  conversionPhase,
  conversionPhaseChangeIn,
  pendingConversion,
} from "./conversionTransition";

jest.mock("ics", () => ({ createEvent: jest.fn() }));

const HOUR_MS = 3_600_000;
const DAY_MS = 24 * HOUR_MS;
const ENDS_AT = Date.UTC(2026, 9, 30, 14, 30);

const SLACK_SOURCE: ConversionSourcePeer = {
  kind: "slack",
  displayName: "Rocicorp",
  chatChannelName: "launch-planning",
  chatChannelKind: "text",
};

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

const HOST = peerState({ id: "host", role: "host", displayName: "Northwind" });

interface ConvertedCopyOptions {
  readonly status?: string;
  readonly transitionEndsAt?: number | null;
  readonly convertedFromPeer?: ConversionSourcePeer;
}

const convertedCopy = ({
  status = "active",
  transitionEndsAt = ENDS_AT,
  convertedFromPeer = SLACK_SOURCE,
}: ConvertedCopyOptions = {}): ConversionOwnPeer => {
  const own = peerState({ id: "copy", role: "peer", status });

  return { ...own, connection: { peers: [HOST, own] }, transitionEndsAt, convertedFromPeer };
};

describe("pendingConversion", () => {
  it("offers the choice on a live converted copy, naming the Slack channel", () => {
    expect(pendingConversion(convertedCopy())).toEqual(
      Option.some({
        peerId: "copy",
        endsAt: ENDS_AT,
        provider: "slack",
        channel: m.connect_conversion_transition_channel({ name: "launch-planning" }),
      }),
    );
  });

  it("carries the Discord provider for a copy converted from a Discord channel", () => {
    const own = convertedCopy({
      convertedFromPeer: {
        kind: "discord",
        displayName: "Rocicorp",
        chatChannelName: "launch",
        chatChannelKind: "text",
      },
    });

    expect(Option.map(pendingConversion(own), ({ provider }) => provider)).toEqual(
      Option.some("discord"),
    );
  });

  it.each([
    ["text", m.connect_conversion_transition_channel({ name: "launch" })],
    ["announcement", m.connect_conversion_transition_channel({ name: "launch" })],
    ["forum", m.connect_conversion_transition_channel_forum({ name: "launch" })],
    ["media", m.connect_conversion_transition_channel_media({ name: "launch" })],
  ] as const)("names a Discord %s channel by its kind", (chatChannelKind, channel) => {
    const own = convertedCopy({
      convertedFromPeer: {
        kind: "discord",
        displayName: "Rocicorp",
        chatChannelName: "launch",
        chatChannelKind,
      },
    });

    expect(Option.map(pendingConversion(own), (pending) => pending.channel)).toEqual(
      Option.some(channel),
    );
  });

  it("names the Slack workspace when the channel name is missing", () => {
    const own = convertedCopy({
      convertedFromPeer: {
        kind: "slack",
        displayName: "Rocicorp",
        chatChannelName: null,
        chatChannelKind: null,
      },
    });

    expect(Option.map(pendingConversion(own), ({ channel }) => channel)).toEqual(
      Option.some("Rocicorp"),
    );
  });

  it("offers nothing once the transition is cleared", () => {
    expect(pendingConversion(convertedCopy({ transitionEndsAt: null }))).toEqual(Option.none());
  });

  it("offers nothing without the Slack peer it converted from", () => {
    const own = { ...convertedCopy(), convertedFromPeer: undefined };

    expect(pendingConversion(own)).toEqual(Option.none());
  });

  it("offers nothing when the copy came from a Reintersect peer", () => {
    const own = convertedCopy({
      convertedFromPeer: {
        kind: "reintersect",
        displayName: "Rocicorp",
        chatChannelName: null,
        chatChannelKind: null,
      },
    });

    expect(pendingConversion(own)).toEqual(Option.none());
  });

  it("offers nothing on a read-only copy", () => {
    expect(pendingConversion(convertedCopy({ status: "disconnected" }))).toEqual(Option.none());
  });

  it("offers nothing on the host circle", () => {
    const host = { ...HOST, connection: { peers: [HOST] }, transitionEndsAt: null };

    expect(pendingConversion({ ...host, convertedFromPeer: undefined })).toEqual(Option.none());
  });
});

describe("conversionPhase", () => {
  it.each([
    [8 * DAY_MS, "open"],
    [7 * DAY_MS + 1, "open"],
    [7 * DAY_MS, "soon"],
    [DAY_MS + 1, "soon"],
    [DAY_MS, "lastDay"],
    [1, "lastDay"],
    [0, "closed"],
    [-HOUR_MS, "closed"],
  ])("with %d ms left is %s", (remaining, phase) => {
    expect(conversionPhase({ endsAt: ENDS_AT, now: ENDS_AT - remaining })).toBe(phase);
  });
});

describe("conversionPhaseChangeIn", () => {
  it.each([
    [10 * DAY_MS, 3 * DAY_MS],
    [4 * DAY_MS, 3 * DAY_MS],
    [5 * HOUR_MS, 5 * HOUR_MS],
  ])("with %d ms left changes phase in %d ms", (remaining, delay) => {
    expect(conversionPhaseChangeIn({ endsAt: ENDS_AT, now: ENDS_AT - remaining })).toEqual(
      Option.some(delay),
    );
  });

  it("never changes once the choice has closed", () => {
    expect(conversionPhaseChangeIn({ endsAt: ENDS_AT, now: ENDS_AT })).toEqual(Option.none());
  });
});

describe("conversionDeadlineLabel", () => {
  it("adds the time of day only on the last day", () => {
    const day = conversionDeadlineLabel({ endsAt: ENDS_AT, phase: "soon" });
    const lastDay = conversionDeadlineLabel({ endsAt: ENDS_AT, phase: "lastDay" });

    expect(day).not.toMatch(/\d{1,2}:\d{2}/);
    expect(lastDay).toMatch(/\d{1,2}:\d{2}/);
  });
});

describe("conversionChoiceFailureLine", () => {
  const failed = (tag: string) => ({ _tag: "EffectQueryFailure", failure: { _tag: tag } });

  it.each([
    ["ConnectConversionClosedError", m.connect_conversion_choice_closed()],
    ["UnauthorizedError", m.connect_conversion_choice_not_admin()],
    ["ConnectPeerNotFoundError", m.connect_conversion_choice_gone()],
    ["DbError", m.connect_conversion_choice_failed()],
  ])("explains %s", (tag, line) => {
    expect(conversionChoiceFailureLine(failed(tag))).toBe(line);
  });

  it("offers a retry for a defect", () => {
    expect(conversionChoiceFailureLine({ _tag: "EffectQueryDefect" })).toBe(
      m.connect_conversion_choice_failed(),
    );
  });
});
