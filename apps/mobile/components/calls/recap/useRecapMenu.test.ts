/// <reference types="jest" />

import type { RecapCall } from "@/components/calls/recap/useRecapCall";
import { renderHook } from "@testing-library/react-native";
import { useRecapMenu } from "./useRecapMenu";

const mockOrg: { current: { publicLinksEnabled: boolean } | undefined } = { current: undefined };

jest.mock("@sentry/react-native", () => ({ captureException: jest.fn() }));
jest.mock("@reintersect/database/zero/react", () => ({
  useQuery: () => [mockOrg.current, { type: "complete" }],
  useZero: () => ({ mutate: jest.fn() }),
}));
jest.mock("@reintersect/zero", () => ({
  queries: { orgs: { current: () => "org" } },
  mutators: { calls: {} },
}));
jest.mock("@/components/calls/callApi", () => ({
  deleteCallRecap: jest.fn(),
  sendCallRecapToGuests: jest.fn(),
}));
jest.mock("@/components/calls/callLinks", () => ({
  copyCallLink: jest.fn(),
  publicRecapUrl: (token: string) => `https://shared.test/recap/${token}`,
  webRecapUrl: () => "https://app.test/recap",
}));
jest.mock("@/lib/confirm", () => ({ confirmDestructive: jest.fn() }));
jest.mock("@/lib/toast", () => ({ showToast: jest.fn() }));

const recap = (recapShareToken: string | null) =>
  ({
    call: {
      id: "call-1",
      postId: "post-1",
      recapShareToken,
      participants: [],
      invites: [],
    },
    status: "ready",
    summary: {},
    teamSlug: "design",
    canDelete: false,
  }) as unknown as RecapCall;

const menuKeys = (shareToken: string | null) =>
  renderHook(() =>
    useRecapMenu({ recap: recap(shareToken), onRetry: jest.fn(), onDeleted: jest.fn() }),
  ).result.current.map(({ key }) => key);

beforeEach(() => {
  mockOrg.current = { publicLinksEnabled: true };
});

it("offers Share on a ready recap while the workspace allows public links", () => {
  expect(menuKeys(null)).toEqual(["share", "copyLink"]);
});

it("hides Share while the workspace has public links off", () => {
  mockOrg.current = { publicLinksEnabled: false };

  expect(menuKeys(null)).toEqual(["copyLink"]);
});

it("keeps Share while the workspace setting is still loading", () => {
  mockOrg.current = undefined;

  expect(menuKeys(null)).toEqual(["share", "copyLink"]);
});

it("keeps an existing recap link manageable whatever the workspace setting", () => {
  mockOrg.current = { publicLinksEnabled: false };

  expect(menuKeys("token-1")).toEqual(["shareLink", "stopSharing", "copyLink"]);
});
