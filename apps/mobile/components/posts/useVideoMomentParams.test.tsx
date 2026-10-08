/// <reference types="jest" />

import { act, renderHook } from "@testing-library/react-native";
import { useVideoMomentParams } from "./useVideoMomentParams";

const mockRouter = { setParams: jest.fn() };
const mockPostContext = { post: { id: "post", teamId: "team" }, setThreadTarget: jest.fn() };

jest.mock("@reintersect/database/zero/react", () => ({
  useQuery: () => [undefined, { type: "unknown" }],
}));
jest.mock("@reintersect/zero", () => ({
  queries: { events: { conversationEventByReplyId: jest.fn() } },
}));
jest.mock("expo-router", () => ({
  useLocalSearchParams: () => ({}),
  useRouter: () => mockRouter,
}));
jest.mock("@/components/posts/AuthorIdentity", () => ({ authorIdentity: jest.fn() }));
jest.mock("@/components/posts/postContext", () => ({ usePost: () => mockPostContext }));
jest.mock("@/components/video/videoMomentReply", () => ({ parseVideoMomentReply: jest.fn() }));

const sentMoment = { assetId: "asset", label: "Demo", timeMs: 42_000 };
const newerMoment = { assetId: "asset", label: "Demo", timeMs: 90_000 };

describe("useVideoMomentParams", () => {
  it("brings back the moment of a rejected reply after it was cleared", () => {
    const { result } = renderHook(useVideoMomentParams);
    act(() => result.current.restoreMoment(sentMoment));
    act(() => result.current.clearMoment());
    expect(result.current.moment).toBeNull();

    act(() => result.current.restoreMoment(sentMoment));

    expect(result.current.moment).toEqual(sentMoment);
  });

  it("keeps a moment chosen after the send", () => {
    const { result } = renderHook(useVideoMomentParams);
    act(() => result.current.restoreMoment(newerMoment));

    act(() => result.current.restoreMoment(sentMoment));

    expect(result.current.moment).toEqual(newerMoment);
  });
});
