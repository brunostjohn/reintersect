// biome-ignore-all lint/correctness/noUndeclaredVariables: Jest supplies its mock API at runtime.
import type { ModelDetails } from "@reintersect/effect/schema";

const mockStorage = { getItemSync: jest.fn(), setItemSync: jest.fn() };

jest.mock("expo-sqlite/kv-store", () => ({ __esModule: true, default: mockStorage }));
jest.mock("@/lib/effect/client", () => ({ ReintersectClientRuntime: {} }));
jest.mock("@/lib/effect/rpc", () => ({ ModelRPCClient: {} }));
jest.mock("@reintersect/effect/schema", () => {
  const { Schema } = require("effect");
  return {
    ConversationTypeSchema: Schema.Literal("reintersect", "claudeCode", "codex"),
    ModelProviderSchema: Schema.Literal("OpenAICodex"),
    ReasoningEffort: Schema.Literal("low", "medium"),
  };
});

const loadModel = (): typeof import("./model") => require("./model");

const model = {
  id: "codex-test",
  provider: "OpenAICodex",
  displayName: "Codex Test",
  reasoningEfforts: ["low", "medium"],
  defaultReasoningEffort: "medium",
} as ModelDetails;

const scope = { userId: "user-a", orgId: "org-a" };

describe("agent model preference", () => {
  beforeEach(() => {
    jest.resetModules();
    jest.clearAllMocks();
    mockStorage.getItemSync.mockReturnValue(null);
    mockStorage.setItemSync.mockReturnValue(undefined);
  });

  it("uses an available model when storage cannot be read", () => {
    mockStorage.getItemSync.mockImplementation(() => {
      throw new Error("storage unavailable");
    });

    expect(loadModel().readAgentModelSelection([model], scope)).toEqual({
      model,
      reasoningEffort: "medium",
    });
  });

  it("reports a failed preference write to the caller", () => {
    mockStorage.setItemSync.mockImplementation(() => {
      throw new Error("storage unavailable");
    });

    expect(loadModel().saveAgentModelSelection({ model, reasoningEffort: "low" }, scope)).toBe(
      false,
    );
  });

  it("keeps a separate model preference for each harness kind", () => {
    const { saveAgentModelSelection } = loadModel();

    saveAgentModelSelection({ model, reasoningEffort: "low" }, scope);
    saveAgentModelSelection(
      { model, reasoningEffort: "low" },
      { ...scope, conversationType: "codex" },
    );

    expect(mockStorage.setItemSync.mock.calls.map(([key]) => key)).toEqual([
      "reintersect::preferences::agent-model::user-a::org-a",
      "reintersect::preferences::agent-model::user-a::org-a::codex",
    ]);
  });

  it("reads storage once per preference and serves later renders from memory", () => {
    const { readAgentModelSelection, saveAgentModelSelection } = loadModel();

    readAgentModelSelection([model], scope);
    saveAgentModelSelection({ model, reasoningEffort: "low" }, scope);

    expect(readAgentModelSelection([model], scope)).toEqual({ model, reasoningEffort: "low" });
    expect(mockStorage.getItemSync).toHaveBeenCalledTimes(1);
  });

  it("remembers the last agent kind", () => {
    const { readAgentKind, saveAgentKind } = loadModel();

    expect(saveAgentKind("claudeCode", scope)).toBe(true);
    expect(mockStorage.setItemSync).toHaveBeenCalledWith(
      "reintersect::preferences::agent-kind::user-a::org-a",
      JSON.stringify("claudeCode"),
    );
    expect(readAgentKind(scope)).toBe("claudeCode");
    expect(readAgentKind({ userId: undefined, orgId: "org-a" })).toBeUndefined();
  });

  it("ignores unknown stored agent kinds", () => {
    mockStorage.getItemSync.mockImplementation((key: string) =>
      key.endsWith("user-a::org-a") ? JSON.stringify("codex") : JSON.stringify("gemini"),
    );
    const { readAgentKind } = loadModel();

    expect(readAgentKind(scope)).toBe("codex");
    expect(readAgentKind({ userId: "user-b", orgId: "org-a" })).toBeUndefined();
  });
});
