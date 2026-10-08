import type { ModelDetails } from "@reintersect/effect/schema";
import { m } from "@reintersect/copy/messages";
import { ModelPicker } from "@/components/models/ModelPicker";
import { FormField } from "@/components/native/FormField";

export interface PostExecuteModelPickerProps {
  models: readonly ModelDetails[];
  showProviderIcon: boolean;
  selectedModel: ModelDetails | undefined;
  onSelectModel: (modelId: string) => void;
}

export const PostExecuteModelPicker = ({
  models,
  showProviderIcon,
  selectedModel,
  onSelectModel,
}: PostExecuteModelPickerProps) => (
  <FormField label={m.mobile_settings_agents_model_label()} className="mt-5">
    <ModelPicker
      status="ready"
      appearance="field"
      testID="postExecuteModel"
      models={models}
      showProviderIcon={showProviderIcon}
      model={selectedModel}
      onSelectModel={(model) => onSelectModel(model.id)}
      onRetry={() => undefined}
    />
  </FormField>
);
