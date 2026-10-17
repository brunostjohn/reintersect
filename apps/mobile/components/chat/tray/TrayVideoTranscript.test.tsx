/// <reference types="jest" />
// biome-ignore-all lint/correctness/noUndeclaredVariables: Jest provides its globals in this test environment.

import type { VideoCue } from "@/components/video/types";
import { fireEvent, render } from "@testing-library/react-native";
import { captureMobileEvent } from "@/lib/analytics";
import { TrayVideoTranscript } from "./TrayVideoTranscript";

const CUES: ReadonlyArray<VideoCue> = [
  { seq: 1, startMs: 0, endMs: 4000, text: "Welcome to the demo." },
  { seq: 2, startMs: 4000, endMs: 9000, text: "Here is the new board." },
];

const mockTranscript = jest.fn((_options: { enabled: boolean }) => ({
  cues: CUES,
  loaded: true,
  state: "ready",
  retry: jest.fn(),
}));

jest.mock("@reintersect/ui-react-native", () => ({
  Text: require("react-native").Text,
  Skeleton: () => null,
  cn: (...classes: ReadonlyArray<string | false | undefined>) => classes.filter(Boolean).join(" "),
}));
jest.mock("@legendapp/list/react-native", () => ({
  LegendList: ({
    data,
    renderItem,
  }: {
    data: ReadonlyArray<VideoCue>;
    renderItem: (info: { item: VideoCue }) => unknown;
  }) => data.map((item) => renderItem({ item })),
}));
jest.mock("@/components/native/Icon", () => ({ Icon: () => null }));
jest.mock("@/lib/analytics", () => ({ captureMobileEvent: jest.fn() }));
jest.mock("./useTrayTranscript", () => ({
  useTrayTranscript: (options: { enabled: boolean }) => mockTranscript(options),
}));

const renderTranscript = (overrides: Partial<Parameters<typeof TrayVideoTranscript>[0]> = {}) =>
  render(
    <TrayVideoTranscript
      fileUploadId="clip"
      durationMs={95_000}
      currentTimeMs={5000}
      onSeek={jest.fn()}
      {...overrides}
    />,
  );

beforeEach(() => {
  mockTranscript.mockClear();
  jest.mocked(captureMobileEvent).mockClear();
});

it("waits for a tap before fetching the transcript", () => {
  const screen = renderTranscript();

  expect(screen.getByText("Transcript · 1:35")).toBeTruthy();
  expect(mockTranscript).toHaveBeenLastCalledWith({ fileUploadId: "clip", enabled: false });
  expect(screen.queryByText("Welcome to the demo.")).toBeNull();
});

it("opens the transcript, reports it once and seeks from a line", () => {
  const onSeek = jest.fn();
  const screen = renderTranscript({ onSeek });

  fireEvent.press(screen.getByText("Transcript · 1:35"));

  expect(mockTranscript).toHaveBeenLastCalledWith({ fileUploadId: "clip", enabled: true });
  expect(captureMobileEvent).toHaveBeenCalledTimes(1);
  expect(captureMobileEvent).toHaveBeenCalledWith("video_transcript_opened", {
    file_upload_id: "clip",
    video_surface: "reply",
    cue_count: 2,
  });

  fireEvent.press(screen.getByText("Here is the new board."));
  expect(onSeek).toHaveBeenCalledWith(4000);
});

it("reveals quote and reply for a line when the chat can reply", () => {
  const onQuote = jest.fn();
  const onReply = jest.fn();
  const screen = renderTranscript({ onQuote, onReply });

  fireEvent.press(screen.getByText("Transcript · 1:35"));
  fireEvent.press(screen.getByLabelText("Show actions for 0:04"));
  fireEvent.press(screen.getByLabelText("Quote this line"));
  fireEvent.press(screen.getByLabelText("Reply at 0:04"));

  expect(onQuote).toHaveBeenCalledWith(CUES[1]);
  expect(onReply).toHaveBeenCalledWith(CUES[1]);
});

it("hides line actions when the chat can't reply", () => {
  const screen = renderTranscript();

  fireEvent.press(screen.getByText("Transcript · 1:35"));

  expect(screen.queryByLabelText("Show actions for 0:04")).toBeNull();
});
