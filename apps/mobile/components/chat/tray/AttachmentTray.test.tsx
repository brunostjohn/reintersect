/// <reference types="jest" />
// biome-ignore-all lint/correctness/noUndeclaredVariables: Jest provides its globals in this test environment.

import type { VideoMomentAttrs } from "@reintersect/tiptap/isomorphic";
import { fireEvent, render } from "@testing-library/react-native";
import { Image } from "react-native";
import { markMenuClosed, markMenuOpen } from "@/components/menus/menuPressGuard";
import { AttachmentTray } from "./AttachmentTray";
import { docItem, fileItem, photoItem, videoItem } from "./trayFixtures";

interface ImageSourceOptions {
  src: string;
  title: string;
  width: number;
  assetBaseUrl: string;
  assetHeaders: Record<string, string>;
}

const mockPush = jest.fn();

jest.mock("expo-router", () => ({ useRouter: () => ({ push: mockPush }) }));
jest.mock("@reintersect/ui-react-native", () => ({
  RemoteImage: require("react-native").Image,
  Text: require("react-native").Text,
  cn: (...classes: ReadonlyArray<string | false | undefined>) => classes.filter(Boolean).join(" "),
}));
jest.mock("@reintersect/tiptap/isomorphic", () => ({ VIDEO_MAX_HEIGHT: 540 }));
jest.mock("@reintersect/tiptap/react-native", () => ({
  THUMBNAIL_IMAGE_WIDTH: 768,
  resolveImageSource: ({ src, title, width, assetBaseUrl, assetHeaders }: ImageSourceOptions) => ({
    uri: `${assetBaseUrl}/asset/image/${src}/${encodeURIComponent(title)}?w=${width}&f=webp`,
    headers: assetHeaders,
  }),
}));
jest.mock("@/components/native/Icon", () => ({ Icon: () => null }));
jest.mock("@/hooks/useAuthHeaders", () => ({ useAuthHeaders: () => ({ Cookie: "session" }) }));
jest.mock("@/lib/constants", () => ({ API_URL: "https://api.test" }));
jest.mock("./TrayVideo", () => ({
  TrayVideo: ({
    view,
    onReplyAtMoment,
  }: {
    view: { fileUploadId: string };
    onReplyAtMoment?: (moment: VideoMomentAttrs) => void;
  }) => {
    const { Pressable, Text } = require("react-native");
    return (
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`video ${view.fileUploadId}`}
        onPress={() => onReplyAtMoment?.({ assetId: view.fileUploadId, timeMs: 12_000, label: "" })}
      >
        <Text>{view.fileUploadId}</Text>
      </Pressable>
    );
  },
}));
jest.mock("./TrayGallery", () => ({
  TrayGallery: ({ openId }: { openId: string | null }) => {
    const { Text } = require("react-native");
    return openId === null ? null : <Text testID="tray-gallery">{openId}</Text>;
  },
}));

const PHOTOS = ["photo-1", "photo-2", "photo-3", "photo-4", "photo-5", "photo-6"].map(photoItem);

beforeEach(() => mockPush.mockClear());

it("renders nothing for a message without attachments", () => {
  const screen = render(<AttachmentTray items={[]} messageId="message" />);

  expect(screen.toJSON()).toBeNull();
});

it("shows four album tiles with the overflow on the last one", () => {
  const screen = render(<AttachmentTray items={PHOTOS} messageId="message" />);

  expect(screen.getByLabelText("View photo-1.jpg")).toBeTruthy();
  expect(screen.getByLabelText("View photo-3.jpg")).toBeTruthy();
  expect(screen.getByLabelText("Show 2 more")).toBeTruthy();
  expect(screen.getByText("+2")).toBeTruthy();
  expect(screen.queryByLabelText("View photo-5.jpg")).toBeNull();
  expect(screen.UNSAFE_getAllByType(Image)).toHaveLength(4);
});

it("asks for a thumbnail with the session headers and paints the blurhash first", () => {
  const screen = render(<AttachmentTray items={[photoItem("photo-1")]} messageId="message" />);
  const [image] = screen.UNSAFE_getAllByType(Image);

  expect(image.props.source).toEqual({
    uri: "https://api.test/asset/image/photo-1/photo-1.jpg?w=768&f=webp",
    headers: { Cookie: "session" },
  });
  expect(image.props.placeholder).toEqual({ blurhash: "LEHV6nWB2yk8pyo0adR*.7kCMdnj" });
  expect(image.props.recyclingKey).toBe("message:photo-1");
});

it("opens the gallery on the tapped photo, including the one behind the overflow", () => {
  const screen = render(<AttachmentTray items={PHOTOS} messageId="message" />);

  fireEvent.press(screen.getByLabelText("View photo-2.jpg"));
  expect(screen.getByTestId("tray-gallery").props.children).toBe("photo-2");

  fireEvent.press(screen.getByLabelText("Show 2 more"));
  expect(screen.getByTestId("tray-gallery").props.children).toBe("photo-4");
});

it("closes the gallery when the tray is reused for another message", () => {
  const screen = render(<AttachmentTray items={PHOTOS} messageId="message" />);

  fireEvent.press(screen.getByLabelText("View photo-2.jpg"));
  expect(screen.getByTestId("tray-gallery").props.children).toBe("photo-2");

  screen.rerender(<AttachmentTray items={PHOTOS} messageId="other-message" />);
  expect(screen.queryByTestId("tray-gallery")).toBeNull();
});

it("opens no photo or file when the press ends the long-press that opened the message menu", () => {
  const screen = render(
    <AttachmentTray
      items={[
        photoItem("photo-1"),
        fileItem({ fileUploadId: "pdf", fileName: "report.pdf", mimeType: "application/pdf" }),
      ]}
      messageId="message"
    />,
  );

  markMenuOpen("message-menu");
  fireEvent.press(screen.getByLabelText("View photo-1.jpg"));
  fireEvent.press(screen.getByLabelText("Open report.pdf"));
  markMenuClosed("message-menu");

  expect(screen.queryByTestId("tray-gallery")).toBeNull();
  expect(mockPush).not.toHaveBeenCalled();
});

it("orders file tiles as documents, previews, then plain files and opens the file viewer", () => {
  const screen = render(
    <AttachmentTray
      items={[
        fileItem({ fileUploadId: "zip", fileName: "bundle.zip", mimeType: "application/zip" }),
        fileItem({
          fileUploadId: "pdf",
          fileName: "report.pdf",
          mimeType: "application/pdf",
          fileSize: 4096,
        }),
        docItem({ fileUploadId: "doc", fileName: " " }, "A long pasted note"),
      ]}
      messageId="message"
    />,
  );

  expect(screen.getAllByRole("button").map((button) => button.props.accessibilityLabel)).toEqual([
    "Read Pasted text",
    "Open report.pdf",
    "Open bundle.zip",
  ]);
  expect(screen.getByText("A long pasted note")).toBeTruthy();

  fireEvent.press(screen.getByLabelText("Open report.pdf"));
  expect(mockPush).toHaveBeenCalledWith({
    pathname: "/file/[id]",
    params: { id: "pdf", size: "4096" },
  });
});

it("gives each video its own player outside the album and passes reply at moment through", () => {
  const onReplyAtMoment = jest.fn();
  const screen = render(
    <AttachmentTray
      items={[photoItem("photo-1"), videoItem("clip-1"), videoItem("clip-2")]}
      messageId="message"
      onReplyAtMoment={onReplyAtMoment}
    />,
  );

  expect(screen.getByLabelText("View photo-1.jpg")).toBeTruthy();
  expect(screen.getByLabelText("video clip-1")).toBeTruthy();
  expect(screen.getByLabelText("video clip-2")).toBeTruthy();

  fireEvent.press(screen.getByLabelText("video clip-2"));
  expect(onReplyAtMoment).toHaveBeenCalledWith({ assetId: "clip-2", timeMs: 12_000, label: "" });
});
