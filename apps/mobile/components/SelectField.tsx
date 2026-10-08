import type { ReactNode } from "react";
import { Text } from "@reintersect/ui-react-native";
import { ChevronsUpDown } from "lucide-react-native";
import { View } from "react-native";
import * as DropdownMenu from "zeego/dropdown-menu";
import { FormField } from "@/components/native/FormField";
import { Icon } from "@/components/native/Icon";
import { haptics } from "@/lib/haptics";

export interface SelectOption<T extends string> {
  value: T;
  label: string;
}

export interface SelectOptionItemsOptions<T extends string> {
  options: readonly SelectOption<T>[];
  value: T;
  onChange: (value: T) => void;
}

export const selectOptionItems = <T extends string>({
  options,
  value,
  onChange,
}: SelectOptionItemsOptions<T>) =>
  options.map((option) => (
    <DropdownMenu.CheckboxItem
      key={option.value}
      value={option.value === value}
      onValueChange={() => onChange(option.value)}
    >
      <DropdownMenu.ItemIndicator />
      <DropdownMenu.ItemTitle>{option.label}</DropdownMenu.ItemTitle>
    </DropdownMenu.CheckboxItem>
  ));

export interface SelectFieldProps {
  label: string;
  value: string;
  leading?: ReactNode;
  helper?: string;
  className?: string;
  testID?: string;
  children: ReactNode;
}

export const SelectField = ({
  label,
  value,
  leading,
  helper,
  className,
  testID,
  children,
}: SelectFieldProps) => (
  <FormField label={label} helper={helper} className={className}>
    <DropdownMenu.Root
      {...({
        onOpenChange: (open: boolean) => {
          if (open) haptics.press();
        },
      } as object)}
    >
      <DropdownMenu.Trigger>
        <View
          testID={testID}
          accessibilityRole="button"
          accessibilityLabel={label}
          accessibilityValue={{ text: value }}
          className="h-11 flex-row items-center gap-2.5 rounded-md border border-input px-3"
        >
          {leading}
          <Text numberOfLines={1} className="min-w-0 flex-1 font-sans text-[16px] text-foreground">
            {value}
          </Text>
          <Icon icon={ChevronsUpDown} size={16} tone="secondary" />
        </View>
      </DropdownMenu.Trigger>
      <DropdownMenu.Content>{children}</DropdownMenu.Content>
    </DropdownMenu.Root>
  </FormField>
);
