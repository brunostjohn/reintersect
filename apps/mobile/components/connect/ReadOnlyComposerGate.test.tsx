/// <reference types="jest" />
// biome-ignore-all lint/correctness/noUndeclaredVariables: Jest provides its globals in this test environment.

import type { OwnConnectPeer } from "@reintersect/connect-svelte/connectIdentity";
import type { CircleConnection } from "./useCircleConnection";
import { connectIdentity } from "@reintersect/connect-svelte/connectIdentity";
import { m } from "@reintersect/copy/messages";
import { render } from "@testing-library/react-native";
import { Text } from "react-native";
import { CircleConnectionContext, useCircleWritable } from "./circleConnectionContext";
import { ReadOnlyComposerGate } from "./ReadOnlyComposerGate";
import { readOnlyDate } from "./readOnlyLine";

jest.mock("ics", () => ({ createEvent: jest.fn() }));
jest.mock("@reintersect/ui-react-native", () => ({
  Text: require("react-native").Text,
  cn: (...classes: unknown[]) => classes.filter(Boolean).join(" "),
}));
jest.mock("@/components/native/Icon", () => ({ Icon: () => null }));

const DISCONNECTED_AT = Date.UTC(2026, 9, 2, 12);

const peer = (seed: Partial<OwnConnectPeer>): OwnConnectPeer => ({
  avatarUrl: null,
  disconnectedAt: null,
  displayName: "Sandbox",
  id: "peer",
  kind: "reintersect",
  organizationId: null,
  role: "peer",
  status: "active",
  statusReason: null,
  updatedAt: 1,
  ...seed,
});

const readOnlyCopy = (): CircleConnection => {
  const host = peer({ displayName: "Reintersect", id: "host", role: "host" });
  const own = peer({
    disconnectedAt: DISCONNECTED_AT,
    status: "disconnected",
    statusReason: "disconnected_by_host",
  });
  const identity = connectIdentity({ ...own, connection: { peers: [host, own] } });

  return {
    complete: true,
    identity,
    notFound: false,
    peer: undefined,
    readOnly: identity.readOnly,
    writable: !identity.readOnly,
  };
};

const WritableProbe = () => <Text>{useCircleWritable() ? "writable" : "read-only"}</Text>;

it("keeps the composer and writes outside a connected circle", () => {
  const screen = render(
    <ReadOnlyComposerGate>
      <Text>reply input</Text>
      <WritableProbe />
    </ReadOnlyComposerGate>,
  );

  expect(screen.getByText("reply input")).toBeTruthy();
  expect(screen.getByText("writable")).toBeTruthy();
});

it("swaps the composer for the read-only banner in a disconnected copy", () => {
  const connection = readOnlyCopy();
  const screen = render(
    <CircleConnectionContext.Provider value={connection}>
      <ReadOnlyComposerGate>
        <Text>reply input</Text>
      </ReadOnlyComposerGate>
      <WritableProbe />
    </CircleConnectionContext.Provider>,
  );

  expect(screen.queryByText("reply input")).toBeNull();
  expect(
    screen.getByText(
      m.connect_sidebar_header_read_only({
        date: readOnlyDate(DISCONNECTED_AT),
        workspace: "Reintersect",
      }),
    ),
  ).toBeTruthy();
  expect(screen.getByText("read-only")).toBeTruthy();
});
