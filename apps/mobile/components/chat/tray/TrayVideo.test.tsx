/// <reference types="jest" />
// biome-ignore-all lint/correctness/noUndeclaredVariables: Jest provides its globals in this test environment.

import { fireEvent, render } from "@testing-library/react-native";
import { TrayVideo } from "./TrayVideo";
import { trayView } from "./trayFixtures";

interface PlaybackState {
  uri: string | null;
  status: string | undefined;
  durationMs: number | null;
  unavailable: boolean;
  failed: boolean;
}

const IDLE: PlaybackState = {
  uri: null,
  status: undefined,
  durationMs: null,
  unavailable: false,
  failed: false,
};

const mockPlayback = jest.fn((_options: { enabled: boolean }) => IDLE);

jest.mock("@reintersect/ui-react-native", () => ({
  RemoteImage: require("react-native").Image,
  Text: require("react-native").Text,
}));
jest.mock("@reintersect/tiptap/isomorphic", () => ({ VIDEO_MAX_HEIGHT: 540 }));
jest.mock("@reintersect/tiptap/react-native", () => ({
  THUMBNAIL_IMAGE_WIDTH: 768,
  resolveImageSource: ({ src }: { src: string }) => ({
    uri: `https://api.test/asset/image/${src}`,
  }),
}));
jest.mock("lucide-react-native", () => ({
  Play: () => null,
  TriangleAlert: () => null,
  VideoOff: () => null,
}));
jest.mock("@/lib/constants", () => ({ API_URL: "https://api.test" }));
jest.mock("./trayVideoPlayback", () => ({
  isPendingPlayback: (status: string | undefined) =>
    status === undefined || status === "Uploading" || status === "Preparing",
  useTrayVideoPlayback: (options: { enabled: boolean }) => ({
    ...mockPlayback(options),
    refresh: () => Promise.resolve(true),
  }),
}));
jest.mock("./TrayVideoPlayer", () => ({
  TrayVideoPlayer: ({ uri }: { uri: string }) => {
    const { Text } = require("react-native");
    return <Text testID="tray-video-player">{uri}</Text>;
  },
}));

const CLIP = trayView({
  fileUploadId: "clip",
  fileName: "clip.mp4",
  mimeType: "video/mp4",
  width: 1920,
  height: 1080,
});

const renderVideo = () =>
  render(<TrayVideo view={CLIP} messageId="message" assetHeaders={{ Cookie: "session" }} />);

beforeEach(() => mockPlayback.mockReset().mockReturnValue(IDLE));

it("paints the poster and fetches no playback token until you press play", () => {
  const screen = renderVideo();

  expect(screen.getByLabelText("Play clip.mp4")).toBeTruthy();
  expect(mockPlayback).toHaveBeenLastCalledWith({ fileUploadId: "clip", enabled: false });
  expect(screen.queryByTestId("tray-video-player")).toBeNull();
});

it("arms the token fetch on press and shows a spinner while it loads", () => {
  const screen = renderVideo();

  fireEvent.press(screen.getByLabelText("Play clip.mp4"));

  expect(mockPlayback).toHaveBeenLastCalledWith({ fileUploadId: "clip", enabled: true });
  expect(screen.queryByLabelText("Play clip.mp4")).toBeNull();
  expect(screen.queryByTestId("tray-video-player")).toBeNull();
});

it("mounts the inline player once the stream is ready", () => {
  const screen = renderVideo();

  mockPlayback.mockReturnValue({ ...IDLE, uri: "https://stream.test/clip.m3u8", status: "Ready" });
  fireEvent.press(screen.getByLabelText("Play clip.mp4"));

  expect(screen.getByTestId("tray-video-player").props.children).toBe(
    "https://stream.test/clip.m3u8",
  );
});

it("says when the video is gone", () => {
  const screen = renderVideo();

  mockPlayback.mockReturnValue({ ...IDLE, unavailable: true });
  fireEvent.press(screen.getByLabelText("Play clip.mp4"));

  expect(screen.getByRole("alert")).toBeTruthy();
  expect(screen.queryByText("Retry")).toBeNull();
});

it("offers a retry when the video failed to process", () => {
  const screen = renderVideo();

  mockPlayback.mockReturnValue({ ...IDLE, status: "Errored" });
  fireEvent.press(screen.getByLabelText("Play clip.mp4"));

  expect(screen.getByRole("alert")).toBeTruthy();
  expect(screen.getByText("Retry")).toBeTruthy();
});
