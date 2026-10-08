/// <reference types="jest" />

import type { ReactNode } from "react";
import { fireEvent, render, waitFor } from "@testing-library/react-native";
import { Alert } from "react-native";
import NewCircleScreen from "@/app/(app)/(tabs)/(home,search)/circle/new";

const mockReplace = jest.fn();
const mockMutate = jest.fn();

jest.mock("@reintersect/database/zero/react", () => ({
  useZero: () => ({ mutate: mockMutate }),
  useQuery: () => [null],
}));
jest.mock("@reintersect/zero", () => ({
  TEAM_DESCRIPTION_MAX_LENGTH: 500,
  mutators: { team: { create: (input: unknown) => input } },
  queries: { circles: { findBySlug: (input: unknown) => input } },
}));
jest.mock("expo-router", () => {
  const { Pressable, Text } = require("react-native") as typeof import("react-native");
  const Toolbar = ({ children }: { children: ReactNode }) => <>{children}</>;
  Toolbar.Button = ({
    onPress,
    disabled,
    children,
  }: {
    onPress: () => void;
    disabled: boolean;
    children: ReactNode;
  }) => (
    <Pressable testID="create" onPress={onPress} disabled={disabled}>
      <Text>{children}</Text>
    </Pressable>
  );
  return {
    Stack: { Screen: () => null, Toolbar },
    useRouter: () => ({ back: jest.fn(), replace: mockReplace }),
  };
});
jest.mock("@reintersect/ui-react-native", () => ({
  Text: require("react-native").Text,
  THEME: jest.requireActual("@reintersect/ui-react-native/theme").THEME,
}));
jest.mock("@/components/native/TextField", () => ({
  TextField: require("react-native").TextInput,
}));
jest.mock("@/components/native/FormField", () => ({
  FormField: ({ children }: { children: ReactNode }) => {
    const { View } = require("react-native") as typeof import("react-native");
    return <View>{children}</View>;
  },
}));
jest.mock("@/components/settings/SettingsScaffold", () => ({
  SettingsScaffold: ({ children }: { children: ReactNode }) => {
    const { View } = require("react-native") as typeof import("react-native");
    return <View>{children}</View>;
  },
}));
jest.mock("@/components/circles/VisibilityOption", () => ({ VisibilityOptions: () => null }));
jest.mock("@/components/circles/settings/NewCircleMembersGroup", () => ({
  NewCircleMembersGroup: () => null,
}));
jest.mock("@/components/emoji/EmojiPickerProvider", () => ({
  useEmojiPicker: () => ({ pickEmoji: jest.fn() }),
}));
jest.mock("@/lib/haptics", () => ({ haptics: { success: jest.fn() } }));
jest.mock("@/lib/runMutation", () => ({ runMutation: jest.fn() }));
jest.mock("@sentry/react-native", () => ({ captureException: jest.fn() }));

it("retains the circle form when the server rejects an optimistic create", async () => {
  mockReplace.mockReset();
  mockMutate.mockReturnValue({
    client: Promise.resolve({ type: "success" }),
    server: Promise.resolve({ type: "error", error: { message: "Rejected" } }),
  });
  const alert = jest.spyOn(Alert, "alert").mockImplementation(() => {});
  const screen = render(<NewCircleScreen />);
  fireEvent.changeText(screen.getByTestId("newCircleNameInput"), "Planning");
  fireEvent.press(screen.getByTestId("create"));
  await waitFor(() => expect(alert).toHaveBeenCalledTimes(1));
  expect(mockReplace).not.toHaveBeenCalled();
  expect(screen.getByTestId("newCircleNameInput").props.value).toBe("Planning");
  expect(screen.getByTestId("newCircleSlugInput").props.value).toBe("planning");
  alert.mockRestore();
});
