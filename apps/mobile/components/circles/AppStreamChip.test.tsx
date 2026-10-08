/// <reference types="jest" />
// biome-ignore-all lint/correctness/noUndeclaredVariables: Jest provides its globals in this test environment.

import type { AppStream } from "@/components/circles/types";
import type { NativeContextMenuItem } from "@/components/native/NativeContextMenu";
import { m } from "@reintersect/copy/messages";
import { render } from "@testing-library/react-native";
import { AppStreamChip } from "./AppStreamChip";

const mockMenus: Array<ReadonlyArray<NativeContextMenuItem>> = [];

jest.mock("@reintersect/database/zero/react", () => ({ useZero: () => ({ mutate: jest.fn() }) }));
jest.mock("@reintersect/zero", () => ({ mutators: { appStream: {} } }));
jest.mock("@reintersect/ui-react-native", () => ({ Text: require("react-native").Text }));
jest.mock("expo-router", () => ({ useRouter: () => ({ push: jest.fn() }) }));
jest.mock("@/components/circles/AppStreamAvatar", () => ({ AppStreamAvatar: () => null }));
jest.mock("@/components/circles/appStreamUnseen", () => ({
  isStreamSubscribed: () => true,
  unseenLabel: (count: number) => `${count}`,
  useAppStreamUnseen: () => ({ complete: true, count: 0 }),
}));
jest.mock("@/components/native/Chip", () => ({ Chip: () => null }));
jest.mock("@/components/native/Icon", () => ({ Icon: () => null }));
jest.mock("@/components/native/NativeContextMenu", () => ({
  NativeContextMenu: ({
    items,
    children,
  }: {
    items: ReadonlyArray<NativeContextMenuItem>;
    children: unknown;
  }) => {
    mockMenus.push(items);
    return children;
  },
}));
jest.mock("@/lib/runMutation", () => ({ runMutation: jest.fn() }));

const STREAM = { id: "stream-1", name: "Deploys", revokedAt: null } as unknown as AppStream;

const menuLabels = (canManage: boolean) => {
  mockMenus.length = 0;
  render(
    <AppStreamChip
      stream={STREAM}
      slug="frens"
      teamId="team-1"
      membershipCreatedAt={0}
      canManage={canManage}
      selected={false}
      onSelect={jest.fn()}
      onCount={jest.fn()}
    />,
  );

  return (mockMenus.at(-1) ?? []).map(({ label }) => label);
};

it("offers stream settings to circle owners and admins", () => {
  expect(menuLabels(true)).toContain(m.common_labels_settings());
});

it("keeps subscriptions but hides stream settings from members", () => {
  const labels = menuLabels(false);

  expect(labels).not.toContain(m.common_labels_settings());
  expect(labels).toHaveLength(1);
});
