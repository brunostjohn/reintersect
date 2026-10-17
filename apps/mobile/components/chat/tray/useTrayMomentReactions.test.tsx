/// <reference types="jest" />
// biome-ignore-all lint/correctness/noUndeclaredVariables: Jest provides its globals in this test environment.

import { act, renderHook, waitFor } from "@testing-library/react-native";
import { captureMobileEvent } from "@/lib/analytics";
import { showToast } from "@/lib/toast";
import { useTrayMomentReactions } from "./useTrayMomentReactions";

const mockMutate = jest.fn();

jest.mock("@paralleldrive/cuid2", () => ({ createId: () => "reaction-new" }));
jest.mock("@reintersect/database/zero/react", () => ({
  useQuery: () => [
    [
      {
        id: "mine",
        emoji: "👍",
        timeMs: 12_000,
        memberId: "member-a",
        member: { user: { name: "Ada Lovelace" } },
      },
      { id: "theirs", emoji: "🎉", timeMs: 12_000, memberId: "member-b", member: undefined },
    ],
  ],
  useZero: () => ({ mutate: mockMutate }),
}));
jest.mock("@reintersect/zero", () => ({
  queries: { videoMomentReactions: { byFileUploadId: () => ({}) } },
  mutators: {
    videoMomentReaction: {
      create: (value: unknown) => ({ create: value }),
      delete: (value: unknown) => ({ delete: value }),
    },
  },
}));
jest.mock("@/lib/member", () => ({ useMyMemberId: () => "member-a" }));
jest.mock("@/lib/analytics", () => ({ captureMobileEvent: jest.fn() }));
jest.mock("@/lib/toast", () => ({ showToast: jest.fn() }));
jest.mock("@sentry/react-native", () => ({ captureException: jest.fn() }));

const accepted = () => ({
  client: Promise.resolve({ type: "success" }),
  server: Promise.resolve({ type: "success" }),
});

beforeEach(() => {
  mockMutate.mockReset();
  jest.mocked(captureMobileEvent).mockClear();
  jest.mocked(showToast).mockClear();
});

it("maps reactions to markers and knows which ones are yours at the playhead", () => {
  const { result } = renderHook(() => useTrayMomentReactions("clip"));

  expect(result.current.markers).toEqual([
    {
      id: "mine",
      emoji: "👍",
      timeMs: 12_000,
      own: true,
      memberId: "member-a",
      actorName: "Ada Lovelace",
      user: { name: "Ada Lovelace" },
    },
    {
      id: "theirs",
      emoji: "🎉",
      timeMs: 12_000,
      own: false,
      memberId: "member-b",
      actorName: undefined,
      user: null,
    },
  ]);
  expect([...result.current.activeEmojis(12_400)]).toEqual(["👍"]);
  expect([...result.current.activeEmojis(30_000)]).toEqual([]);
});

it("adds a reaction at the second the video is paused on", async () => {
  mockMutate.mockReturnValueOnce(accepted());
  const { result } = renderHook(() => useTrayMomentReactions("clip"));

  act(() => {
    expect(result.current.toggle({ emoji: "❤️", timeMs: 12_700, source: "overlay_quick" })).toBe(
      "add",
    );
  });

  await waitFor(() =>
    expect(captureMobileEvent).toHaveBeenCalledWith("video_moment_reaction_selected", {
      file_upload_id: "clip",
      emoji: "❤️",
      action: "add",
      source: "overlay_quick",
    }),
  );
  expect(mockMutate).toHaveBeenCalledWith({
    create: expect.objectContaining({
      id: "reaction-new",
      fileUploadId: "clip",
      emoji: "❤️",
      timeMs: 12_000,
    }),
  });
});

it("removes your own reaction when you pick it again", async () => {
  mockMutate.mockReturnValueOnce(accepted());
  const { result } = renderHook(() => useTrayMomentReactions("clip"));

  act(() => {
    expect(result.current.toggle({ emoji: "👍", timeMs: 12_000, source: "marker_panel" })).toBe(
      "remove",
    );
  });

  await waitFor(() => expect(mockMutate).toHaveBeenCalledWith({ delete: { id: "mine" } }));
  await waitFor(() =>
    expect(captureMobileEvent).toHaveBeenCalledWith(
      "video_moment_reaction_selected",
      expect.objectContaining({ action: "remove" }),
    ),
  );
});

it("shows the web's error and captures nothing when the server rejects", async () => {
  mockMutate.mockReturnValueOnce({
    client: Promise.resolve({ type: "success" }),
    server: Promise.resolve({ type: "error", error: { message: "Rejected" } }),
  });
  const { result } = renderHook(() => useTrayMomentReactions("clip"));

  act(() => {
    result.current.toggle({ emoji: "❤️", timeMs: 1000, source: "overlay_picker" });
  });

  await waitFor(() =>
    expect(showToast).toHaveBeenCalledWith({
      title: "Couldn't add that reaction.",
      kind: "error",
    }),
  );
  expect(captureMobileEvent).not.toHaveBeenCalled();
});
