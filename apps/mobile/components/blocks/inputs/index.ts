import type { BlockNodeRenderers } from "@/components/blocks/core/types";
import { UiChoiceGroup } from "./UiChoiceGroup";
import { UiDateTimePicker } from "./UiDateTimePicker";
import { UiForm } from "./UiForm";
import { UiSelect } from "./UiSelect";
import { UiTextInput } from "./UiTextInput";
import { UiToggle } from "./UiToggle";

export const inputNodes: BlockNodeRenderers = {
  uiChoiceGroup: UiChoiceGroup,
  uiSelect: UiSelect,
  uiToggle: UiToggle,
  uiTextInput: UiTextInput,
  uiDateTimePicker: UiDateTimePicker,
  uiForm: UiForm,
};
