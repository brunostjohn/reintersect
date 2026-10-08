// biome-ignore-all lint/correctness/noUndeclaredVariables: Jest supplies its mock API at runtime.
import type { ModelDetails } from "@reintersect/effect/schema";
import * as SecureStore from "expo-secure-store";
import {
  readAgentKind,
  readAgentModelSelection,
  saveAgentKind,
  saveAgentModelSelection,
} from "./model";

jest.mock("expo-secure-store", () => ({ getItem: jest.fn(), setItem: jest.fn() }));
jest.mock("@sentry/react-native", () => ({ captureException: jest.fn() }));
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

const model = {
  id: "codex-test",
  provider: "OpenAICodex",
  displayName: "Codex Test",
  reasoningEfforts: ["low", "medium"],
  defaultReasoningEffort: "medium",
} as ModelDetails;

describe("agent model preference", () => {
  beforeEach(() => jest.clearAllMocks());

  it("uses an available model when SecureStore cannot be read", () => {
    jest.mocked(SecureStore.getItem).mockImplementation(() => {
      throw new Error("storage unavailable");
    });

    expect(readAgentModelSelection([model], { userId: "user-a", orgId: "org-a" })).toEqual({
      model,
      reasoningEffort: "medium",
    });
  });

  it("reports a failed preference write to the caller", () => {
    jest.mocked(SecureStore.setItem).mockImplementation(() => {
      throw new Error("storage unavailable");
    });

    expect(
      saveAgentModelSelection(
        { model, reasoningEffort: "low" },
        { userId: "user-a", orgId: "org-a" },
      ),
    ).toBe(false);
  });

  it("keeps a separate model preference for each harness kind", () => {
    jest.mocked(SecureStore.setItem).mockImplementation(() => undefined);
    const scope = { userId: "user-a", orgId: "org-a" };

    saveAgentModelSelection({ model, reasoningEffort: "low" }, scope);
    saveAgentModelSelection(
      { model, reasoningEffort: "low" },
      { ...scope, conversationType: "codex" },
    );

    expect(jest.mocked(SecureStore.setItem).mock.calls.map(([key]) => key)).toEqual([
      "reintersect_agent_model_user-a_org-a",
      "reintersect_agent_model_user-a_org-a_codex",
    ]);
  });

  it("remembers the last agent kind and ignores unknown stored values", () => {
    jest.mocked(SecureStore.setItem).mockImplementation(() => undefined);
    const scope = { userId: "user-a", orgId: "org-a" };

    expect(saveAgentKind("claudeCode", scope)).toBe(true);
    expect(SecureStore.setItem).toHaveBeenCalledWith(
      "reintersect_agent_kind_user-a_org-a",
      "claudeCode",
    );

    jest.mocked(SecureStore.getItem).mockReturnValueOnce("codex").mockReturnValueOnce("gemini");
    expect(readAgentKind(scope)).toBe("codex");
    expect(readAgentKind(scope)).toBeUndefined();
    expect(readAgentKind({ userId: undefined, orgId: "org-a" })).toBeUndefined();
  });
});
