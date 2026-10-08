/// <reference types="jest" />
// biome-ignore-all lint/correctness/noUndeclaredVariables: Jest provides its globals in this test environment.

import { m } from "@reintersect/copy/messages";
import { readOnlyDate, readOnlyLine } from "./readOnlyLine";

jest.mock("ics", () => ({ createEvent: jest.fn() }));

const SINCE = Date.UTC(2026, 9, 2, 12);
const OWN = "peer-own";
const HOST = "peer-host";
const workspace = "Reintersect";
const date = readOnlyDate(SINCE);

interface PeerState {
  status: string;
  statusReason?: string | null;
}

const peerRow = (id: string, role: "host" | "peer", state: PeerState, kind = "reintersect") => ({
  id,
  kind,
  role,
  status: state.status,
  statusReason: state.statusReason ?? null,
});

const line = (own: PeerState, host: PeerState = { status: "active" }, chat?: string) =>
  readOnlyLine({
    ownPeerId: OWN,
    peers: [
      peerRow(HOST, "host", host),
      ...(chat === undefined ? [] : [peerRow("peer-chat", "peer", { status: "active" }, chat)]),
      peerRow(OWN, "peer", own),
    ],
    since: SINCE,
    workspace,
  });

it("says the host disconnected this copy", () => {
  expect(line({ status: "disconnected", statusReason: "disconnected_by_host" })).toBe(
    m.connect_sidebar_header_read_only({ date, workspace }),
  );
});

it("says this workspace disconnected", () => {
  expect(line({ status: "disconnected", statusReason: "disconnected_by_peer" })).toBe(
    m.connect_sidebar_header_read_only_self({ date, workspace }),
  );
});

it("says the host removed the shared circle", () => {
  expect(line({ status: "active" }, { status: "gone" })).toBe(
    m.connect_sidebar_header_read_only_gone({ date, workspace }),
  );
});

it("says the conversation stayed in Slack by choice", () => {
  expect(line({ status: "disconnected", statusReason: "stayed_on_chat" }, undefined, "slack")).toBe(
    m.connect_sidebar_header_read_only_stayed({ date }),
  );
});

it("says the conversation stayed on Discord by choice", () => {
  expect(
    line({ status: "disconnected", statusReason: "stayed_on_chat" }, undefined, "discord"),
  ).toBe(m.connect_sidebar_header_read_only_stayed_discord({ date }));
});

it("says nobody chose before the transition expired", () => {
  expect(
    line({ status: "disconnected", statusReason: "transition_expired" }, undefined, "slack"),
  ).toBe(m.connect_sidebar_header_read_only_expired({ date }));
  expect(
    line({ status: "disconnected", statusReason: "transition_expired" }, undefined, "discord"),
  ).toBe(m.connect_sidebar_header_read_only_expired_discord({ date }));
});

it("falls back to the ended line for a conversion reason without a chat peer", () => {
  expect(line({ status: "disconnected", statusReason: "stayed_on_chat" })).toBe(
    m.connect_sidebar_header_read_only_ended({ date, workspace }),
  );
});

it("falls back to the ended line for a revoked or gone copy", () => {
  expect(line({ status: "revoked" })).toBe(
    m.connect_sidebar_header_read_only_ended({ date, workspace }),
  );
  expect(line({ status: "gone", statusReason: "circle_deleted" })).toBe(
    m.connect_sidebar_header_read_only_ended({ date, workspace }),
  );
});
