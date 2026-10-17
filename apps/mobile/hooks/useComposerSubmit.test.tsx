/// <reference types="jest" />

import { act, renderHook } from "@testing-library/react-native";
import { useComposerSubmit } from "./useComposerSubmit";

interface MutationRequest {
  name: string;
  args: Record<string, unknown>;
}

type Details = { type: "success" } | { type: "error"; error: { message: string } };

const mockMutate = jest.fn();
const mockReplace = jest.fn();
const mockBack = jest.fn();
const mockCanGoBack = jest.fn();
const mockCurrentRoute = jest.fn();
const mockCapture = jest.fn();
const mockToast = jest.fn();

jest.mock("@reintersect/database/zero/react", () => ({
  useZero: () => ({ mutate: mockMutate }),
}));
jest.mock("@reintersect/tiptap/isomorphic", () => ({
  buildDocFromText: (text: string) => ({ content: [{ type: "text", text }], type: "doc" }),
  getContentStatus: () => ({ ready: true }),
  trimJsonContent: (content: unknown) => content,
}));
jest.mock("@reintersect/zero", () => ({
  mutators: {
    post: { create: (args: unknown) => ({ args, name: "post.create" }) },
    postDraft: { promote: (args: unknown) => ({ args, name: "postDraft.promote" }) },
  },
}));
jest.mock("expo-router", () => ({
  useNavigationContainerRef: () => ({ getCurrentRoute: mockCurrentRoute }),
  useRouter: () => ({ back: mockBack, canGoBack: mockCanGoBack, replace: mockReplace }),
}));
jest.mock("@/lib/analytics", () => ({
  captureMobileEvent: (...args: unknown[]) => mockCapture(...args),
}));
jest.mock("@/lib/haptics", () => ({ haptics: { success: jest.fn() } }));
jest.mock("@/lib/toast", () => ({ showToast: (...args: unknown[]) => mockToast(...args) }));
jest.mock("@sentry/react-native", () => ({ captureException: jest.fn() }));

const success: Details = { type: "success" };
const rejected: Details = { error: { message: "Rejected" }, type: "error" };

const result = (client: Promise<Details>, server: Promise<Details>) => ({ client, server });

const options = (overrides: Record<string, unknown> = {}) => ({
  attachmentCount: 0,
  attachmentsReady: true,
  bodyIsEmpty: false,
  buildAttachmentNodes: () => [],
  circle: { emoji: "", name: "Circle", slug: "circle", teamId: "team" },
  draftId: undefined,
  getBodyDoc: async () => ({
    content: [{ type: "paragraph", content: [{ type: "text", text: "Body" }] }],
    type: "doc",
  }),
  getDraftRevision: () => 1,
  isCurrentOwner: () => true,
  onSubmitted: jest.fn(),
  title: "A post",
  ...overrides,
});

const flushPromises = () =>
  act(async () => {
    await new Promise((resolve) => setImmediate(resolve));
  });

const openedConversationId = () => {
  const [path] = mockReplace.mock.calls[0] as [string];
  return path.replace("/conversation/", "");
};

const stayOnOpenedConversation = () =>
  mockCurrentRoute.mockImplementation(() => ({
    name: "conversation/[id]",
    params: { id: openedConversationId() },
  }));

const rejectOnServer = () => {
  const server = Promise.withResolvers<Details>();
  mockMutate.mockImplementation((request: MutationRequest) =>
    request.name === "post.create"
      ? result(Promise.resolve(success), server.promise)
      : result(Promise.resolve(success), Promise.resolve(success)),
  );
  return () => server.resolve(rejected);
};

const promoteCalls = () =>
  mockMutate.mock.calls
    .map(([request]: [MutationRequest]) => request)
    .filter((request) => request.name === "postDraft.promote");

describe("useComposerSubmit", () => {
  beforeEach(() => {
    mockMutate.mockReset();
    mockReplace.mockReset();
    mockBack.mockReset();
    mockCanGoBack.mockReset();
    mockCurrentRoute.mockReset();
    mockCapture.mockReset();
    mockToast.mockReset();
  });

  it("clears the draft and navigates once the client applies, without waiting for the server", async () => {
    const server = Promise.withResolvers<Details>();
    const onSubmitted = jest.fn();
    mockMutate.mockReturnValue(result(Promise.resolve(success), server.promise));
    const { result: hook } = renderHook(() => useComposerSubmit(options({ onSubmitted })));

    await act(async () => {
      await hook.current.submit();
    });

    expect(onSubmitted).toHaveBeenCalledWith(1);
    expect(mockReplace).toHaveBeenCalledTimes(1);
    expect(mockToast).not.toHaveBeenCalled();
  });

  it("keeps newer edits when the revision changes before the client applies", async () => {
    const client = Promise.withResolvers<Details>();
    const revision = { current: 1 };
    const onSubmitted = jest.fn();
    mockMutate.mockReturnValue(result(client.promise, Promise.resolve(success)));
    const { result: hook } = renderHook(() =>
      useComposerSubmit(options({ getDraftRevision: () => revision.current, onSubmitted })),
    );

    act(() => {
      void hook.current.submit();
    });
    await flushPromises();
    expect(mockMutate).toHaveBeenCalledTimes(1);
    revision.current = 2;
    client.resolve(success);
    await flushPromises();

    expect(onSubmitted).not.toHaveBeenCalled();
    expect(mockReplace).toHaveBeenCalledTimes(1);
    expect(mockCapture).not.toHaveBeenCalled();
  });

  it("does not clear or navigate a reopened draft when its client write settles", async () => {
    const client = Promise.withResolvers<Details>();
    const owner = { current: true };
    const onSubmitted = jest.fn();
    mockMutate.mockReturnValue(result(client.promise, Promise.resolve(success)));
    const { result: hook } = renderHook(() =>
      useComposerSubmit(options({ isCurrentOwner: () => owner.current, onSubmitted })),
    );

    act(() => {
      void hook.current.submit();
    });
    await flushPromises();
    expect(mockMutate).toHaveBeenCalledTimes(1);
    owner.current = false;
    client.resolve(success);
    await flushPromises();

    expect(onSubmitted).not.toHaveBeenCalled();
    expect(mockReplace).not.toHaveBeenCalled();
  });

  it("keeps the composer open when the client rejects the write", async () => {
    const onSubmitted = jest.fn();
    mockMutate.mockReturnValue(result(Promise.resolve(rejected), Promise.resolve(rejected)));
    const { result: hook } = renderHook(() => useComposerSubmit(options({ onSubmitted })));

    await act(async () => {
      await hook.current.submit();
    });

    await flushPromises();

    expect(onSubmitted).not.toHaveBeenCalled();
    expect(mockReplace).not.toHaveBeenCalled();
    expect(mockBack).not.toHaveBeenCalled();
    expect(mockToast).toHaveBeenCalledTimes(1);
    expect(hook.current.pending).toBe(false);
    expect(promoteCalls()).toHaveLength(0);
    expect(mockCapture.mock.calls).toEqual([["post_create_failed", { target_circle_id: "team" }]]);
  });

  it("saves the post back to its draft after a server rejection", async () => {
    const server = Promise.withResolvers<Details>();
    mockMutate.mockImplementation((request: MutationRequest) =>
      request.name === "post.create"
        ? result(Promise.resolve(success), server.promise)
        : result(Promise.resolve(success), Promise.resolve(success)),
    );
    const { result: hook } = renderHook(() =>
      useComposerSubmit(options({ draftId: "draftcuid000000000000001" })),
    );

    await act(async () => {
      await hook.current.submit();
    });
    expect(mockReplace).toHaveBeenCalledTimes(1);
    expect(mockToast).not.toHaveBeenCalled();

    server.resolve(rejected);
    await flushPromises();

    expect(promoteCalls()).toEqual([
      expect.objectContaining({
        args: expect.objectContaining({ id: "draftcuid000000000000001", teamId: "team" }),
      }),
    ]);
    expect(mockToast).toHaveBeenCalledTimes(1);
  });

  it("publishes the resolved content and saves the raw content back to the draft", async () => {
    const reject = rejectOnServer();
    const resolved = { content: [{ type: "paragraph" }], type: "doc" };
    const { result: hook } = renderHook(() =>
      useComposerSubmit(options({ resolveContent: () => resolved })),
    );

    await act(async () => {
      await hook.current.submit();
    });
    reject();
    await flushPromises();

    const [create] = mockMutate.mock.calls.map(([request]: [MutationRequest]) => request);
    expect(create?.args.content).toBe(resolved);
    expect(promoteCalls().map((request) => request.args.content)).toEqual([
      await options().getBodyDoc(),
    ]);
  });

  it("saves the draft without a circle when the circle rejects it", async () => {
    mockMutate.mockImplementation((request: MutationRequest) => {
      if (request.name === "post.create") {
        return result(Promise.resolve(success), Promise.resolve(rejected));
      }
      return request.args.teamId === null
        ? result(Promise.resolve(success), Promise.resolve(success))
        : result(Promise.resolve(success), Promise.resolve(rejected));
    });
    const { result: hook } = renderHook(() => useComposerSubmit(options()));

    await act(async () => {
      await hook.current.submit();
    });
    await flushPromises();

    expect(promoteCalls().map((request) => request.args.teamId)).toEqual(["team", null]);
    expect(mockToast).toHaveBeenCalledTimes(1);
  });

  it("reports the rejection once and goes back from the rolled-back conversation", async () => {
    const reject = rejectOnServer();
    mockCanGoBack.mockReturnValue(true);
    const { result: hook } = renderHook(() => useComposerSubmit(options()));

    await act(async () => {
      await hook.current.submit();
    });
    stayOnOpenedConversation();
    reject();
    await flushPromises();

    expect(mockCapture.mock.calls).toEqual([["post_create_failed", { target_circle_id: "team" }]]);
    expect(mockBack).toHaveBeenCalledTimes(1);
    expect(mockReplace).toHaveBeenCalledTimes(1);
    expect(mockToast).toHaveBeenCalledTimes(1);
  });

  it("replaces the rolled-back conversation with its circle when there is nothing to go back to", async () => {
    const reject = rejectOnServer();
    mockCanGoBack.mockReturnValue(false);
    const { result: hook } = renderHook(() => useComposerSubmit(options()));

    await act(async () => {
      await hook.current.submit();
    });
    stayOnOpenedConversation();
    reject();
    await flushPromises();

    expect(mockBack).not.toHaveBeenCalled();
    expect(mockReplace).toHaveBeenCalledTimes(2);
    expect(mockReplace).toHaveBeenLastCalledWith("/circle/circle");
  });

  it("stays put when the user already left the rolled-back conversation", async () => {
    const reject = rejectOnServer();
    mockCanGoBack.mockReturnValue(true);
    mockCurrentRoute.mockReturnValue({ name: "person/[id]", params: { id: "member" } });
    const { result: hook } = renderHook(() => useComposerSubmit(options()));

    await act(async () => {
      await hook.current.submit();
    });
    reject();
    await flushPromises();

    expect(mockBack).not.toHaveBeenCalled();
    expect(mockReplace).toHaveBeenCalledTimes(1);
    expect(mockCapture).toHaveBeenCalledTimes(1);
    expect(promoteCalls()).toHaveLength(1);
  });
});
