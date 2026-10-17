/// <reference types="jest" />

import type { ReactNode } from "react";
import { m } from "@reintersect/copy/messages";
import { fireEvent, render, waitFor } from "@testing-library/react-native";
import NotificationSettingsScreen from "@/app/(app)/settings/notifications";

const mockPermission = { status: "undetermined" };
const mockMutate = jest.fn((mutation: unknown) => ({
  client: Promise.resolve({ type: "success", mutation }),
  server: Promise.resolve({ type: "success" }),
}));
const mockSetDndCallsRing = jest.fn((args: { enabled: boolean }) => ({ setDndCallsRing: args }));
const mockMe: { current: { dndCallsRing: boolean } | undefined } = {
  current: { dndCallsRing: true },
};
const mockRequestPushPermission = jest.fn(() => {
  mockPermission.status = "granted";
  return Promise.reject(new Error("Token registration failed"));
});

jest.mock("@sentry/react-native", () => ({ captureException: jest.fn() }));
jest.mock("expo-notifications", () => ({
  getPermissionsAsync: () => Promise.resolve({ status: mockPermission.status }),
}));
jest.mock("@/hooks/usePushNotifications", () => ({
  requestPushPermission: () => mockRequestPushPermission(),
}));
jest.mock("@/components/settings/SettingsScaffold", () => ({
  SettingsScaffold: ({ children }: { children: ReactNode }) => {
    const { View } = require("react-native") as typeof import("react-native");
    return <View>{children}</View>;
  },
}));
jest.mock("@/components/settings/SettingsButton", () => ({
  SettingsButton: ({ label, onPress }: { label: string; onPress: () => void }) => {
    const { Pressable, Text } = require("react-native") as typeof import("react-native");
    return (
      <Pressable onPress={onPress}>
        <Text>{label}</Text>
      </Pressable>
    );
  },
}));
jest.mock("@/components/native/Icon", () => ({ Icon: () => null }));
jest.mock("@reintersect/database/zero/react", () => ({
  useQuery: () => [mockMe.current, { type: mockMe.current === undefined ? "unknown" : "complete" }],
  useZero: () => ({ mutate: mockMutate }),
}));
jest.mock("@reintersect/zero", () => ({
  mutators: {
    member: { setDndCallsRing: (args: { enabled: boolean }) => mockSetDndCallsRing(args) },
  },
  queries: { people: { meMember: () => "meMember" } },
}));
jest.mock("@/components/native/InsetGroup", () => ({
  InsetGroup: ({ header, children }: { header?: string; children: ReactNode }) => {
    const { Text, View } = require("react-native") as typeof import("react-native");
    return (
      <View>
        {header ? <Text>{header}</Text> : null}
        {children}
      </View>
    );
  },
}));
jest.mock("@/components/settings/GroupedRows", () => ({
  GroupedSwitchRow: ({
    testID,
    label,
    value,
    onValueChange,
  }: {
    testID: string;
    label: string;
    value: boolean;
    onValueChange: (value: boolean) => void;
  }) => {
    const { Pressable, Text } = require("react-native") as typeof import("react-native");
    return (
      <Pressable
        testID={testID}
        accessibilityState={{ checked: value }}
        onPress={() => onValueChange(!value)}
      >
        <Text>{label}</Text>
      </Pressable>
    );
  },
}));
jest.mock("@/components/settings/SettingsControls", () => ({
  SettingsMessageRow: ({ title }: { title: string }) => {
    const { Text } = require("react-native") as typeof import("react-native");
    return <Text>{title}</Text>;
  },
}));
jest.mock("@/hooks/useStatusColor", () => ({ useStatusColor: () => "#000000" }));
jest.mock("@reintersect/ui-react-native", () => ({
  Button: require("react-native").Pressable,
  Skeleton: () => null,
  Text: require("react-native").Text,
}));

it("shows granted OS permission and a registration error when token sync fails", async () => {
  mockPermission.status = "undetermined";
  mockRequestPushPermission.mockClear();
  const screen = render(<NotificationSettingsScreen />);

  fireEvent.press(await screen.findByText(m.common_actions_enable()));

  await waitFor(() => expect(screen.getByText(m.mobile_push_enabled())).toBeTruthy());
  expect(screen.getByText(m.mobile_push_sync_failed())).toBeTruthy();
  expect(screen.getByText(m.mobile_push_open_device_settings())).toBeTruthy();
  expect(mockRequestPushPermission).toHaveBeenCalledTimes(1);
});

it("shows the Do not disturb calls switch from your member row and saves a change", async () => {
  mockPermission.status = "granted";
  mockMe.current = { dndCallsRing: true };
  mockSetDndCallsRing.mockClear();
  mockMutate.mockClear();
  const screen = render(<NotificationSettingsScreen />);

  expect(screen.getByText(m.member_status_presence_dnd())).toBeTruthy();
  const toggle = screen.getByTestId("settingsDndCallsRingSwitch");
  expect(toggle.props.accessibilityState).toEqual({ checked: true });

  fireEvent.press(toggle);

  expect(mockSetDndCallsRing).toHaveBeenCalledWith({ enabled: false });
  await waitFor(() => expect(mockMutate).toHaveBeenCalledTimes(1));
});

it("holds the switch place while your member row loads", () => {
  mockMe.current = undefined;
  const screen = render(<NotificationSettingsScreen />);

  expect(screen.queryByTestId("settingsDndCallsRingSwitch")).toBeNull();
  expect(screen.getByText(m.member_status_dnd_calls_label())).toBeTruthy();
});
