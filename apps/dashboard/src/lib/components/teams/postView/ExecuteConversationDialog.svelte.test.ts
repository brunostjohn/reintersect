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
  noteReady: false,
  executePost: vi.fn(),
  onSend: undefined as (() => void) | undefined,
}));

vi.mock("@reintersect/ui", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@reintersect/ui")>()),
  useIsPhone: () => ({ current: false }),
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
const gateState = $state({ blocked: false });

vi.mock("$lib/components/agents/hooks", () => ({
  useModelProviderGate: () => ({
    get blocked() {
      return gateState.blocked;
    },
    get blockedBy() {
      return gateState.blocked ? "missingForModel" : undefined;
    },
    staleProviders: [],
  }),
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
  createTiptap: (config: { onSend: () => void }) => {
    mounted.onSend = config.onSend;

    return {
      editor: { state: { doc: {} }, commands: { focus: vi.fn() } },
      getJSON: () => ({ type: "doc", content: [] }),
      clear: vi.fn(),
    };
  },
  getDocStatus: () => ({ ready: mounted.noteReady }),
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
  gateState.blocked = false;
  mounted.noteReady = false;
  mounted.onSend = undefined;
  mounted.executePost.mockReset();
  mounted.executePost.mockResolvedValue(true);
});

afterEach(cleanup);

describe("ExecuteConversationDialog", () => {
  it("reveals instructions without offering to hide them", async () => {
    renderDialog();
    await fireEvent.click(screen.getByRole("button", { name: "Optional instructions" }));

    expect(screen.queryByRole("button", { name: "Optional instructions" })).toBeNull();
    expect(screen.getByText("Optional instructions")).toBeTruthy();
  });

  it("shows an existing note before submitting it", async () => {
    mounted.noteReady = true;
    renderDialog();
    pickModel("claude-opus", "AnthropicClaudeCode", "high");

    expect(screen.queryByRole("button", { name: "Optional instructions" })).toBeNull();
    expect(screen.getByText("Optional instructions")).toBeTruthy();
    await fireEvent.click(submit());

    expect(mounted.executePost).toHaveBeenCalledWith(
      expect.objectContaining({ note: { type: "doc", content: [] } }),
    );
  });

  it("keeps entered instructions visible while switching through a blocked provider", async () => {
    renderDialog();
    pickModel("claude-opus", "AnthropicClaudeCode", "high");
    await fireEvent.click(screen.getByRole("button", { name: "Optional instructions" }));
    mounted.noteReady = true;

    flushSync(() => {
      gateState.blocked = true;
    });
    expect(screen.getByText("Optional instructions")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Optional instructions" })).toBeNull();
    expect(submit().hasAttribute("disabled")).toBe(true);

    flushSync(() => {
      gateState.blocked = false;
    });
    expect(screen.queryByRole("button", { name: "Optional instructions" })).toBeNull();
    expect(screen.getByText("Optional instructions")).toBeTruthy();
    await fireEvent.click(submit());

    expect(mounted.executePost).toHaveBeenCalledWith(
      expect.objectContaining({ note: { type: "doc", content: [] } }),
    );
  });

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

  it("runs the post once when a second submit arrives after the run started", async () => {
    renderDialog();
    pickModel("claude-opus", "AnthropicClaudeCode", "high");

    mounted.onSend?.();
    await vi.waitFor(() => expect(mounted.executePost).toHaveBeenCalledTimes(1));
    mounted.onSend?.();
    await Promise.resolve();

    expect(mounted.executePost).toHaveBeenCalledTimes(1);
  });

  it("lets the user submit again when the run did not start", async () => {
    mounted.executePost.mockResolvedValueOnce(false);
    renderDialog();
    pickModel("claude-opus", "AnthropicClaudeCode", "high");

    await fireEvent.click(submit());
    await vi.waitFor(() => expect(submit().hasAttribute("disabled")).toBe(false));
    await fireEvent.click(submit());

    expect(mounted.executePost).toHaveBeenCalledTimes(2);
  });

  it("ignores a held Cmd+Enter that repeats", async () => {
    renderDialog();
    pickModel("claude-opus", "AnthropicClaudeCode", "high");

    await fireEvent.keyDown(screen.getByRole("dialog"), {
      key: "Enter",
      metaKey: true,
      repeat: true,
    });

    expect(mounted.executePost).not.toHaveBeenCalled();
  });
});
