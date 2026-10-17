/// <reference types="jest" />
// biome-ignore-all lint/correctness/noUndeclaredVariables: Jest provides its globals in this test environment.

import { fireEvent, render, waitFor } from "@testing-library/react-native";
import { captureMobileEvent } from "@/lib/analytics";
import { showToast } from "@/lib/toast";
import { VideoMomentReactions } from "./VideoMomentReactions";

const mockMutate = jest.fn();

jest.mock("@reintersect/ui-react-native", () => ({ Text: require("react-native").Text }));
jest.mock("@reintersect/effect/schema", () => ({
  videoMomentBucketMs: (timeMs: number) => Math.floor(timeMs / 1000) * 1000,
}));
jest.mock("@reintersect/database/zero/react", () => ({
  useQuery: () => [[]],
  useZero: () => ({ mutate: mockMutate }),
}));
jest.mock("@reintersect/zero", () => ({
  queries: { videoMomentReactions: { byFileUploadId: () => ({}) } },
  mutators: {
    videoMomentReaction: { create: (value: unknown) => value, delete: (value: unknown) => value },
  },
}));
jest.mock("@/components/emoji/EmojiPickerProvider", () => ({
  useEmojiPicker: () => ({ pickEmoji: (select: (emoji: string) => void) => select("👍") }),
}));
jest.mock("@/components/reactions/ReactionList", () => ({
  ReactionList: ({ onAdd }: { onAdd: () => void }) => {
    const { Pressable, Text } = require("react-native");
    return (
      <Pressable accessibilityRole="button" onPress={onAdd}>
        <Text>Add reaction</Text>
      </Pressable>
    );
  },
}));
jest.mock("@/lib/member", () => ({ useMyMemberId: () => "member-a" }));
jest.mock("@/lib/analytics", () => ({ captureMobileEvent: jest.fn() }));
jest.mock("@/lib/toast", () => ({ showToast: jest.fn() }));
jest.mock("@sentry/react-native", () => ({ captureException: jest.fn() }));

const mockCapture = jest.mocked(captureMobileEvent);
const mockToast = jest.mocked(showToast);

it("allows retry after a server-rejected moment reaction and captures only accepted reactions", async () => {
  mockMutate
    .mockReturnValueOnce({
      client: Promise.resolve({ type: "success" }),
      server: Promise.resolve({ type: "error", error: { message: "Rejected" } }),
    })
    .mockReturnValueOnce({
      client: Promise.resolve({ type: "success" }),
      server: Promise.resolve({ type: "success" }),
    });
  const screen = render(<VideoMomentReactions fileUploadId="video-a" timeMs={13_000} />);

  fireEvent.press(screen.getByRole("button", { name: "Add reaction" }));
  await waitFor(() => expect(mockToast).toHaveBeenCalledTimes(1));
  expect(mockCapture).not.toHaveBeenCalled();

  fireEvent.press(screen.getByRole("button", { name: "Add reaction" }));
  await waitFor(() =>
    expect(mockCapture).toHaveBeenCalledWith("video_moment_reaction_selected", {
      file_upload_id: "video-a",
      emoji: "👍",
      action: "add",
      source: "overlay_picker",
    }),
  );
  expect(mockMutate).toHaveBeenCalledTimes(2);
});
