/// <reference types="jest" />

import { agentMenuItems } from "./AgentPicker";

jest.mock("@reintersect/ui-react-native", () => ({ Text: require("react-native").Text }));
jest.mock("@/components/agents/AgentKindChip", () => ({ AgentKindIcon: () => null }));
jest.mock("@/components/models/ModelPicker", () => ({ MODEL_PICKER_CLASSES: {} }));
jest.mock("@/components/menus/NativeDropdown", () => ({ NativeDropdown: () => null }));
jest.mock("@/components/native/Icon", () => ({ Icon: () => null }));
jest.mock("@/hooks/useAgentNoun", () => ({ useAgentNoun: () => ({}) }));
jest.mock("@/components/agents/agentConversationMeta", () => ({}));
jest.mock("@reintersect/effect/schema", () => ({
  HARNESS_MODEL_PROVIDER: { claudeCode: "AnthropicClaudeCode", codex: "OpenAICodex" },
}));

it("marks every agent with its kind and shows a stale agent as a muted reconnect row", () => {
  const onConnect = jest.fn();
  const [ready, connect] = agentMenuItems({
    selected: "claudeCode",
    availability: { reintersect: "ready", claudeCode: "ready", codex: "reconnect" },
    onSelect: jest.fn(),
    onConnect,
  });

  expect(ready?.submenu).toMatchObject([
    { label: "Reintersect", icon: "brand-reintersect", checked: false },
    { label: "Claude Code", icon: "brand-claude", checked: true },
  ]);
  expect(connect?.submenu).toMatchObject([
    { label: "Codex", subtitle: "Reconnect", icon: "brand-openai", muted: true },
  ]);
  connect?.submenu?.[0]?.onPress?.();
  expect(onConnect).toHaveBeenCalledWith("codex");
});

it("offers Connect for an agent that was never linked", () => {
  const [, connect] = agentMenuItems({
    selected: "reintersect",
    availability: { reintersect: "ready", claudeCode: "connect", codex: "connect" },
    onSelect: jest.fn(),
    onConnect: jest.fn(),
  });

  expect(connect?.submenu?.map((item) => [item.label, item.subtitle])).toEqual([
    ["Claude Code", "Connect"],
    ["Codex", "Connect"],
  ]);
});
