import type { SelectOption } from "@reintersect/tiptap/isomorphic/blockUi";
import type { NativeMenuItem } from "@/components/native/types";
import type { SelectControlProps } from "./types";
import { groupSelectOptions } from "@reintersect/tiptap/isomorphic/blockUiView";
import { ChevronDown } from "lucide-react-native";
import { BlockDropdown } from "@/components/blocks/core/BlockDropdown";
import { Icon } from "@/components/native/Icon";
import { ControlBox } from "./Field";

export interface OptionsSelectProps extends SelectControlProps {
  readonly options: ReadonlyArray<SelectOption>;
  readonly onChange: (value: string) => void;
}

export const OptionsSelect = ({ options, value, onChange, ...control }: OptionsSelectProps) => {
  const box = (
    <ControlBox {...control} trailing={<Icon icon={ChevronDown} size={14} tone="secondary" />} />
  );
  const items = groupSelectOptions(options).map(
    (group): NativeMenuItem => ({
      label: group.heading,
      inline: true,
      submenu: group.options.map((option) => ({
        label: option.label,
        checked: option.value === value,
        onPress: () => {
          if (option.value !== value) onChange(option.value);
        },
      })),
    }),
  );

  return control.disabled ? box : <BlockDropdown items={items}>{box}</BlockDropdown>;
};
