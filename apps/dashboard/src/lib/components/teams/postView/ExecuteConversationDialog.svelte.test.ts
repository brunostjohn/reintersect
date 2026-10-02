import type { ConversationType } from "@reintersect/database/browser";
import { cleanup, fireEvent, render, screen } from "@testing-library/svelte";
import { flushSync } from "svelte";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import ExecuteConversationDialog from "./ExecuteConversationDialog.svelte";

type ModelChange = (modelId: string, provider: string, reasoningEffort?: string) => void;

interface PickerProps {
  readonly selected: ConversationType;
  readonly onChange: (kind: ConversationType) => void;
}

interface SelectorProps {
  readonly agent: ConversationType;
  readonly onModelChange: ModelChange;
}

const mounted = vi.hoisted(() => ({
  picker: undefined as PickerProps | undefined,
  selector: undefined as SelectorProps | undefined,
  flag: true,
  executePost: vi.fn(),
}));

vi.mock("$lib/hooks/useAgentHarnessesFlag.svelte", () => ({
  useAgentHarnessesFlag: () => ({
    get flagValue() {
      return mounted.flag;
    },
  }),
}));
vi.mock("$lib/hooks/useExecutePost.svelte", () => ({
  useExecutePost: () => mounted.executePost,
}));
vi.mock("$lib/components/agents/hooks", () => ({
  useModelProviderGate: () => ({ blocked: false, blockedBy: undefined, staleProviders: [] }),
}));
vi.mock("$lib/components/agents/composer/AgentPicker.svelte", () => ({
  default: (_anchor: unknown, props: PickerProps) => {
    mounted.picker = props;
  },
}));
vi.mock("$lib/components/agents/composer/ModelSelector.svelte", () => ({
  default: (_anchor: unknown, props: SelectorProps) => {
    mounted.selector = props;
  },
}));
vi.mock("$lib/components/agents/composer/NoModelProvider.svelte", () => ({ default: () => {} }));
vi.mock("@reintersect/tiptap-svelte", () => ({
  createTiptap: () => ({
    editor: { state: { doc: {} } },
    getJSON: () => ({}),
    clear: vi.fn(),
  }),
  getDocStatus: () => ({ ready: false }),
  trimJsonContent: (content: unknown) => content,
  Tiptap: () => {},
}));

const renderDialog = () =>
  render(ExecuteConversationDialog, {
    props: {
      open: true,
      postId: "post-execute",
      teamId: "team-execute",
      circle: null,
      source: "actions_bar",
    },
  });

const submit = () => screen.getByRole("button", { name: "Execute" });

const pickModel: ModelChange = (...args) => {
  mounted.selector?.onModelChange(...args);
  flushSync();
};

beforeEach(() => {
  mounted.picker = undefined;
  mounted.selector = undefined;
  mounted.flag = true;
  mounted.executePost.mockReset();
  mounted.executePost.mockResolvedValue(true);
});

afterEach(cleanup);

describe("ExecuteConversationDialog", () => {
  it("narrows the models to the chosen agent and runs the post on that agent", async () => {
    renderDialog();

    expect(mounted.selector?.agent).toBe("reintersect");

    pickModel("gpt-codex", "OpenAICodex", "medium");
    mounted.picker?.onChange("claudeCode");
    flushSync();

    expect(mounted.picker?.selected).toBe("claudeCode");
    expect(mounted.selector?.agent).toBe("claudeCode");
    expect(submit().hasAttribute("disabled")).toBe(true);

    pickModel("claude-opus", "AnthropicClaudeCode", "high");
    await fireEvent.click(submit());

    expect(mounted.executePost).toHaveBeenCalledWith(
      expect.objectContaining({
        postId: "post-execute",
        teamId: "team-execute",
        agent: "claudeCode",
        model: { modelId: "claude-opus", provider: "AnthropicClaudeCode", reasoningEffort: "high" },
        skippedDialog: false,
      }),
    );
  });

  it("runs on Reintersect with no agent picker while agents are off", async () => {
    mounted.flag = false;
    renderDialog();

    expect(mounted.picker).toBeUndefined();
    expect(mounted.selector?.agent).toBe("reintersect");

    pickModel("claude-opus", "AnthropicClaudeCode", "high");
    await fireEvent.click(submit());

    expect(mounted.executePost).toHaveBeenCalledWith(
      expect.objectContaining({ agent: "reintersect" }),
    );
  });
});
