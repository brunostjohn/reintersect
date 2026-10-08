/// <reference types="jest" />

import type { ReactNode } from "react";
import { m } from "@reintersect/copy/messages";
import { fireEvent, render, waitFor } from "@testing-library/react-native";
import NotificationSettingsScreen from "@/app/(app)/settings/notifications";

const mockPermission = { status: "undetermined" };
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
jest.mock("@/hooks/useStatusColor", () => ({ useStatusColor: () => "#000000" }));
jest.mock("@reintersect/ui-react-native", () => ({
  Button: require("react-native").Pressable,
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
