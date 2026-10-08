import type { ModelDetails, ReasoningEffort } from "@reintersect/effect/schema";
import type { ModelMenuBranch, ModelMenuNode, ModelProvider } from "@/components/models/types";
import type { NativeMenuItem } from "@/components/native/types";
import type { NativeIconName } from "@/lib/nativeIcons.generated";
import { reasoningEffortLabel } from "@/components/agents/agentConversationMeta";
import { branchHoldsModel, modelLeafLabel, modelMenuTree } from "@/components/models/modelMenuTree";

export const MODEL_PROVIDER_MENU_ICONS = {
  AnthropicClaudeCode: "brand-claude",
  OpenAICodex: "brand-openai",
} as const satisfies Record<ModelProvider, NativeIconName>;

export interface ModelMenuItemsOptions {
  models: readonly ModelDetails[];
  selected: ModelDetails | undefined;
  onSelectModel: (model: ModelDetails) => void;
}

const isSelected = (candidate: ModelDetails, selected: ModelDetails | undefined) =>
  selected !== undefined &&
  candidate.id === selected.id &&
  candidate.provider === selected.provider;

const branchIcon = (branch: ModelMenuBranch): NativeIconName | undefined => {
  if (branch.kind === "provider") return MODEL_PROVIDER_MENU_ICONS[branch.provider];
  if (branch.kind === "fixtures") return "flask-conical";
  return undefined;
};

const nodeItem = (node: ModelMenuNode, options: ModelMenuItemsOptions): NativeMenuItem => {
  if (node.kind === "model")
    return {
      label: node.label,
      icon: MODEL_PROVIDER_MENU_ICONS[node.model.provider],
      checked: isSelected(node.model, options.selected),
      onPress: () => options.onSelectModel(node.model),
    };
  return {
    label: node.label,
    icon: branchIcon(node),
    subtitle:
      options.selected !== undefined && branchHoldsModel(node, options.selected)
        ? modelLeafLabel(options.selected)
        : undefined,
    submenu: node.children.map((child) => nodeItem(child, options)),
  };
};

export const modelMenuItems = (options: ModelMenuItemsOptions): NativeMenuItem[] =>
  modelMenuTree(options.models).map((node) => nodeItem(node, options));

export interface EffortMenuItemsOptions {
  efforts: readonly ReasoningEffort[];
  selected: ReasoningEffort | undefined;
  onSelect: (effort: ReasoningEffort) => void;
}

export const effortMenuItems = ({
  efforts,
  selected,
  onSelect,
}: EffortMenuItemsOptions): NativeMenuItem[] =>
  efforts.map((effort) => ({
    label: reasoningEffortLabel(effort),
    checked: effort === selected,
    onPress: () => onSelect(effort),
  }));

export const reverseForBottomAnchor = (items: readonly NativeMenuItem[]): NativeMenuItem[] =>
  [...items]
    .reverse()
    .map((item) =>
      item.submenu ? { ...item, submenu: reverseForBottomAnchor(item.submenu) } : item,
    );
