/// <reference types="jest" />

import { fireEvent, render } from "@testing-library/react-native";
import { Image } from "react-native";
import { AgentMessageAttachments } from "./AgentMessageAttachments";

const mockPush = jest.fn();
jest.mock("expo-router", () => ({ useRouter: () => ({ push: mockPush }) }));
jest.mock("@reintersect/ui-react-native", () => ({
  RemoteImage: require("react-native").Image,
  Text: require("react-native").Text,
}));
jest.mock("@/components/native/Icon", () => ({ Icon: () => null, useIconColor: () => "#000000" }));
jest.mock("@/hooks/useAuthHeaders", () => ({ useAuthHeaders: () => ({ Cookie: "session" }) }));

it("keeps attachment-only user and assistant turns navigable in their stored order", () => {
  const screen = render(
    <AgentMessageAttachments
      attachments={[
        { position: 2, fileUpload: { id: "video", fileName: "Clip.mp4", mimeType: "video/mp4" } },
        {
          position: 1,
          fileUpload: { id: "file", fileName: "Notes.pdf", mimeType: "application/pdf" },
        },
      ]}
    />,
  );

  expect(screen.getAllByRole("button").map((button) => button.props.accessibilityLabel)).toEqual([
    "Notes.pdf",
    "Clip.mp4",
  ]);
  fireEvent.press(screen.getByRole("button", { name: "Notes.pdf" }));
  fireEvent.press(screen.getByRole("button", { name: "Clip.mp4" }));
  expect(mockPush).toHaveBeenNthCalledWith(1, { pathname: "/file/[id]", params: { id: "file" } });
  expect(mockPush).toHaveBeenNthCalledWith(2, { pathname: "/video/[id]", params: { id: "video" } });
});

it("asks for a webp thumbnail of an image attachment", () => {
  const screen = render(
    <AgentMessageAttachments
      attachments={[
        { position: 1, fileUpload: { id: "photo", fileName: "Photo.png", mimeType: "image/png" } },
      ]}
    />,
  );

  expect(screen.UNSAFE_getByType(Image).props.source).toEqual({
    uri: expect.stringMatching(/\/asset\/image\/photo\?w=320&f=webp$/),
    headers: { Cookie: "session" },
  });
});
