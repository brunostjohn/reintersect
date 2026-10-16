/// <reference types="jest" />

import { renderHook, waitFor } from "@testing-library/react-native";
import { useIntegrationBlockActions } from "./useIntegrationBlockActions";

const mockRpc = {
  DispatchIntegrationBlockAction: jest.fn(),
  SearchIntegrationBlockOptions: jest.fn(),
  RefreshIntegrationBlock: jest.fn(),
};
const mockMutate = jest.fn();
const mockToast = jest.fn();

jest.mock("@/lib/effect/rpc", () => {
  const { Context } = require("effect");

  return { IntegrationBlocksRPCClient: Context.GenericTag("IntegrationBlocksRPCClient") };
});
jest.mock("@/lib/effect/client", () => {
  const { Layer, ManagedRuntime } = require("effect");
  const { IntegrationBlocksRPCClient } = require("@/lib/effect/rpc");

  return {
    ReintersectClientRuntime: ManagedRuntime.make(
      Layer.sync(IntegrationBlocksRPCClient, () => mockRpc),
    ),
  };
});
jest.mock("@reintersect/database/zero/react", () => ({ useZero: () => ({ mutate: mockMutate }) }));
jest.mock("@reintersect/zero", () => ({
  mutators: {
    integrationBlock: {
      setViewerValue: (args: unknown) => ({ name: "setViewerValue", args }),
      reopen: (args: unknown) => ({ name: "reopen", args }),
    },
  },
}));
jest.mock("@/lib/toast", () => ({ showToast: (toast: unknown) => mockToast(toast) }));
jest.mock("@/lib/runMutation", () => ({ runMutation: jest.fn() }));

const { Effect, Schema } = jest.requireActual<typeof import("effect")>("effect");

class BackendOfflineError extends Schema.TaggedError<BackendOfflineError>()(
  "BackendOfflineError",
  {},
) {}

const mutation = (type: "success" | "error") => ({
  client: Promise.resolve({ type }),
  server: Promise.resolve({ type }),
});

const adapter = () => renderHook(() => useIntegrationBlockActions()).result.current;

beforeEach(() => {
  jest.clearAllMocks();
});

describe("useIntegrationBlockActions", () => {
  it("dispatches through the RPC without the inputs the viewer left empty", async () => {
    mockRpc.DispatchIntegrationBlockAction.mockReturnValue(
      Effect.succeed({ status: "completed", notice: { tone: "success", text: "Approved" } }),
    );

    await expect(
      adapter().dispatch({
        blockId: "block_1",
        revision: 3,
        ref: "a0",
        input: { reason: "Looks good", slot: null, notify: true },
      }),
    ).resolves.toEqual({ status: "completed", notice: { tone: "success", text: "Approved" } });
    expect(mockRpc.DispatchIntegrationBlockAction).toHaveBeenCalledWith({
      blockId: "block_1",
      revision: 3,
      ref: "a0",
      input: { reason: "Looks good", notify: true },
    });
  });

  it("reports an unreachable backend as unavailable", async () => {
    mockRpc.DispatchIntegrationBlockAction.mockReturnValue(Effect.fail(new BackendOfflineError()));

    await expect(
      adapter().dispatch({ blockId: "block_1", revision: 3, ref: "a0" }),
    ).resolves.toEqual({ status: "failed", reason: "unavailable" });
    expect(mockRpc.DispatchIntegrationBlockAction).toHaveBeenCalledWith({
      blockId: "block_1",
      revision: 3,
      ref: "a0",
    });
  });

  it("turns a failed option search into a failed outcome", async () => {
    mockRpc.SearchIntegrationBlockOptions.mockReturnValue(Effect.fail(new BackendOfflineError()));

    await expect(
      adapter().searchOptions({ blockId: "block_1", revision: 3, ref: "a1", query: "ad" }),
    ).resolves.toEqual({ status: "failed" });
  });

  it("refreshes without surfacing a failure", async () => {
    mockRpc.RefreshIntegrationBlock.mockReturnValue(Effect.fail(new BackendOfflineError()));

    adapter().refresh?.("block_1");

    await waitFor(() =>
      expect(mockRpc.RefreshIntegrationBlock).toHaveBeenCalledWith({ blockId: "block_1" }),
    );
    expect(mockToast).not.toHaveBeenCalled();
  });

  it("saves a vote through the Zero mutator and only speaks on failure", async () => {
    mockMutate.mockReturnValueOnce(mutation("success")).mockReturnValueOnce(mutation("error"));
    const actions = adapter();

    actions.setViewerValue({ blockId: "block_1", input: "i:venue", value: "lisbon" });
    actions.setViewerValue({ blockId: "block_1", input: "i:venue", value: null });

    expect(mockMutate).toHaveBeenNthCalledWith(1, {
      name: "setViewerValue",
      args: { blockId: "block_1", input: "i:venue", value: "lisbon" },
    });
    await waitFor(() =>
      expect(mockToast).toHaveBeenCalledWith({
        kind: "error",
        title: "Your choice didn't save. Try again.",
      }),
    );
    expect(mockToast).toHaveBeenCalledTimes(1);
  });

  it("toasts when a reopen does not land", async () => {
    mockMutate.mockReturnValueOnce({
      client: Promise.resolve({ type: "success" }),
      server: Promise.reject(new Error("offline")),
    });

    adapter().reopen("block_1");

    expect(mockMutate).toHaveBeenCalledWith({ name: "reopen", args: { blockId: "block_1" } });
    await waitFor(() =>
      expect(mockToast).toHaveBeenCalledWith({
        kind: "error",
        title: "This block didn't reopen. Try again.",
      }),
    );
  });
});
