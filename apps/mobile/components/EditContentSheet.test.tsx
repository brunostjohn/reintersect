/// <reference types="jest" />

import { fireEvent, render, waitFor } from "@testing-library/react-native";
import { Pressable, Text } from "react-native";
import { EditContentSheetProvider, useEditContentSheet } from "./EditContentSheet";

const mockToast = jest.fn();
const mockCaptureException = jest.fn();
const onSave = jest.fn();
const mockContent = { type: "doc", content: [{ type: "paragraph" }] };
const mockEditedContent = { type: "doc", content: [{ type: "paragraph", text: "Edited" }] };

jest.mock("@reintersect/tiptap/enriched", () => ({
  analyzeMobileEditability: (body: unknown) => ({
    editable: true,
    body,
    trailingAttachments: [],
  }),
}));
jest.mock("@/components/editor/BlockedEditSheet", () => ({
  BlockedEditSheet: () => null,
}));
jest.mock("@/components/native/NativeSheet", () => ({ NativeSheet: () => null }));
jest.mock("@/components/EditSheetBody", () => ({
  EditSheetBody: ({
    session,
    onSaved,
  }: {
    session: { body: unknown };
    onSaved: (result: { content: unknown; title: string }) => void;
  }) => {
    const { Pressable: MockPressable, Text: MockText } = require("react-native");
    return (
      <MockPressable
        testID="saveEdit"
        onPress={() => onSaved({ content: mockEditedContent, title: "" })}
      >
        <MockText>{JSON.stringify(session.body)}</MockText>
      </MockPressable>
    );
  },
}));
jest.mock("@/lib/toast", () => ({ showToast: (...args: unknown[]) => mockToast(...args) }));
jest.mock("@sentry/react-native", () => ({
  captureException: (...args: unknown[]) => mockCaptureException(...args),
}));

const Trigger = () => {
  const edit = useEditContentSheet();
  return (
    <Pressable
      testID="openEdit"
      onPress={() =>
        edit.present({
          content: mockContent,
          heading: "Edit",
          onSave,
          webPath: "/test",
        })
      }
    >
      <Text>Open</Text>
    </Pressable>
  );
};

beforeEach(() => {
  mockToast.mockReset();
  mockCaptureException.mockReset();
  onSave.mockReset();
});

it("closes at once and stays closed when the save succeeds", async () => {
  onSave.mockResolvedValue(undefined);

  const screen = render(
    <EditContentSheetProvider>
      <Trigger />
    </EditContentSheetProvider>,
  );
  fireEvent.press(screen.getByTestId("openEdit"));
  fireEvent.press(screen.getByTestId("saveEdit"));

  expect(screen.queryByTestId("saveEdit")).toBeNull();
  await waitFor(() =>
    expect(onSave).toHaveBeenCalledWith({ content: mockEditedContent, title: "" }),
  );
  expect(mockToast).not.toHaveBeenCalled();
  expect(screen.queryByTestId("saveEdit")).toBeNull();
});

it("reopens the edit with the unsaved content after a rejected save", async () => {
  onSave.mockRejectedValue(new Error("Rejected"));

  const screen = render(
    <EditContentSheetProvider>
      <Trigger />
    </EditContentSheetProvider>,
  );
  fireEvent.press(screen.getByTestId("openEdit"));
  fireEvent.press(screen.getByTestId("saveEdit"));

  expect(screen.queryByTestId("saveEdit")).toBeNull();
  await waitFor(() => expect(mockToast).toHaveBeenCalledTimes(1));
  expect(mockCaptureException).toHaveBeenCalledTimes(1);
  expect(screen.getByText(JSON.stringify(mockEditedContent))).toBeTruthy();
});
