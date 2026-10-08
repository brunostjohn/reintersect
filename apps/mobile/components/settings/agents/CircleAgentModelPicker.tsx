import type { ModelDetails, ReasoningEffort } from "@reintersect/effect/schema";
import type { CircleAgentModelChoice } from "@/components/settings/agents/circleAgentModels";
import { m } from "@reintersect/copy/messages";
import { Text } from "@reintersect/ui-react-native";
import { View } from "react-native";
import { ModelPicker } from "@/components/models/ModelPicker";
import {
  choiceFor,
  choiceModel,
  EFFORT_LABELS,
  effectiveEffort,
} from "@/components/settings/agents/circleAgentModels";
import { SettingsValueRow } from "@/components/settings/SettingsControls";
import { SettingsRowDivider } from "@/components/settings/SettingsScaffold";

interface CircleAgentModelPickerProps {
  models: readonly ModelDetails[];
  choice: CircleAgentModelChoice | undefined;
  onChange: (choice: CircleAgentModelChoice) => void;
  testID?: string;
}

export const CircleAgentModelPicker = ({
  models,
  choice,
  onChange,
  testID,
}: CircleAgentModelPickerProps) => {
  const selected = choice === undefined ? undefined : choiceModel(models, choice);
  const selectedEffort =
    selected === undefined ? null : effectiveEffort(selected, choice?.reasoningEffort);
  const efforts = selected?.reasoningEfforts ?? [];

  return (
    <>
      <SettingsRowDivider inset="none" />
      <View className="min-h-14 flex-row items-center gap-4 px-4 py-3.5">
        <Text className="min-w-0 flex-1 font-medium text-sm">
          {m.mobile_settings_agents_model_label()}
        </Text>
        <ModelPicker
          status="ready"
          appearance="pill"
          testID={testID}
          models={models}
          model={selected}
          onSelectModel={(model) => {
            if (model.id === selected?.id && model.provider === selected.provider) return;
            onChange(choiceFor(model, choice?.reasoningEffort ?? null));
          }}
          onRetry={() => undefined}
        />
      </View>
      {selected !== undefined && selectedEffort !== null && efforts.length > 0 ? (
        <>
          <SettingsRowDivider inset="none" />
          <SettingsValueRow<ReasoningEffort>
            label={m.agents_reasoning_effort_label()}
            value={selectedEffort}
            options={efforts.map((effort) => ({ value: effort, label: EFFORT_LABELS[effort]() }))}
            onChange={(effort) => onChange(choiceFor(selected, effort))}
          />
        </>
      ) : null}
    </>
  );
};
