/// <reference types="jest" />
// biome-ignore-all lint/correctness/noUndeclaredVariables: Jest provides its globals in this test environment.

import type { CircleChatPreloadSignal } from "./circleChatOpenTarget";
import { readStateOf, teamHeadOf } from "@/components/circlesAll/circleStateFixtures";
import { circleChatOpenTarget, isPreloadableChatCircle } from "./circleChatOpenTarget";

jest.mock("@reintersect/effect/schema", () => ({ CIRCLE_AGENT_ACTOR_ID: "circle-agent" }));
jest.mock("@reintersect/zero/helpers", () =>
  jest.requireActual("@/components/chat/model/jestMocks").zeroHelpersMock(),
);
jest.mock("@/components/chat/model/rows", () => ({ streamRow: jest.fn() }));

interface SignalFields {
  readonly kind?: "chat" | "posts";
  readonly external?: boolean;
  readonly read?: string | null;
  readonly latest?: string | null;
}

const signal = ({
  kind = "chat",
  external = false,
  read = "01B",
  latest = "01B",
}: SignalFields = {}): CircleChatPreloadSignal => ({
  teamId: "a",
  team: { kind, external, ...teamHeadOf({ id: "a", latestStreamEntryId: latest }) },
  membership: readStateOf({ chatReadEntryId: read }),
});

describe("circleChatOpenTarget", () => {
  it("lands on the read position when the circle has unread chat", () => {
    expect(circleChatOpenTarget(signal({ read: "01A", latest: "01C" }))).toEqual({
      kind: "read",
      teamId: "a",
      readEntryId: "01A",
      landing: true,
    });
  });

  it("opens at the end when everything is read or nothing was ever read", () => {
    expect(circleChatOpenTarget(signal())).toEqual({
      kind: "read",
      teamId: "a",
      readEntryId: "01B",
      landing: false,
    });
    expect(circleChatOpenTarget(signal({ read: null, latest: "01C" }))).toEqual({
      kind: "read",
      teamId: "a",
      readEntryId: null,
      landing: false,
    });
  });
});

describe("isPreloadableChatCircle", () => {
  it("accepts internal chat circles only", () => {
    expect(isPreloadableChatCircle(signal())).toBe(true);
    expect(isPreloadableChatCircle(signal({ kind: "posts" }))).toBe(false);
    expect(isPreloadableChatCircle(signal({ external: true }))).toBe(false);
  });
});
