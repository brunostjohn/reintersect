/// <reference types="jest" />

import { act, renderHook, waitFor } from "@testing-library/react-native";
import { useCopyConversation } from "./useCopyConversation";

const mockServer = { type: "success" as string };
const mockMutate = jest.fn(() => ({
  client: Promise.resolve({ type: "success" }),
  server: Promise.resolve(
    mockServer.type === "success"
      ? { type: "success" }
      : { type: "error", error: { message: "too large" } },
  ),
}));
const mockCleanup = jest.fn();
const mockPreload = jest.fn(() => ({ cleanup: mockCleanup }));
const mockCopy = jest.fn((args) => args);
const mockPush = jest.fn();
const mockShowToast = jest.fn();

jest.mock("@reintersect/database/zero/react", () => ({
  useZero: () => ({ mutate: mockMutate, preload: mockPreload }),
}));
jest.mock("@reintersect/zero", () => ({
  AGENT_CONVERSATION_EVENTS_PAGE_SIZE: 50,
  mutators: { ai: { copyConversation: (args: unknown) => mockCopy(args) } },
  queries: {
    ai: { conversation: (args: unknown) => args, conversationEvents: (args: unknown) => args },
  },
}));
jest.mock("expo-router", () => ({ useRouter: () => ({ push: mockPush }) }));
jest.mock("@/lib/toast", () => ({ showToast: (options: unknown) => mockShowToast(options) }));

beforeEach(() => {
  jest.clearAllMocks();
  mockServer.type = "success";
});

it("branches through a reply, shows the check, then opens the new chat", async () => {
  const { result } = renderHook(() => useCopyConversation("source"));

  act(() => result.current.fork("reply"));

  expect(mockCopy).toHaveBeenCalledWith(
    expect.objectContaining({ sourceConversationId: "source", throughAssistantMessageId: "reply" }),
  );
  expect(result.current.isPending).toBe(true);
  expect(mockShowToast).not.toHaveBeenCalled();
  await waitFor(() => expect(result.current.isSuccess).toBe(true));
  expect(mockPush).not.toHaveBeenCalled();
  await waitFor(() => expect(mockPush).toHaveBeenCalledTimes(1), { timeout: 2000 });

  const { newConversationId } = mockCopy.mock.calls[0][0];

  expect(mockPush).toHaveBeenCalledWith({
    pathname: "/agent/[id]",
    params: { id: newConversationId },
  });
  expect(mockShowToast).toHaveBeenCalledWith(expect.objectContaining({ kind: "success" }));
  expect(mockPreload).toHaveBeenCalledWith({ id: newConversationId }, { ttl: "5m" });
  expect(mockCleanup).toHaveBeenCalledTimes(2);
  await waitFor(() => expect(result.current.isPending).toBe(false));
});

it("copies the whole chat with pending feedback and no reply boundary", async () => {
  const { result } = renderHook(() => useCopyConversation("source"));

  act(() => result.current.copy());

  expect(mockCopy.mock.calls[0][0]).not.toHaveProperty("throughAssistantMessageId");
  expect(mockShowToast).toHaveBeenCalledWith(expect.objectContaining({ kind: "loading" }));
  await waitFor(() => expect(mockPush).toHaveBeenCalledTimes(1));
  expect(result.current.isSuccess).toBe(false);
});

it("stays put and reports a failed branch", async () => {
  mockServer.type = "error";
  const { result } = renderHook(() => useCopyConversation("source"));

  act(() => result.current.fork("reply"));

  await waitFor(() =>
    expect(mockShowToast).toHaveBeenCalledWith(expect.objectContaining({ kind: "error" })),
  );
  expect(mockPush).not.toHaveBeenCalled();
  await waitFor(() => expect(result.current.isPending).toBe(false));
});
