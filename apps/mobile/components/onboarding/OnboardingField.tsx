import type { Ref } from "react";
import type { TextInput, TextInputProps } from "react-native";
import { Input } from "@reintersect/ui-react-native";
import { FormField } from "@/components/native/FormField";

export interface OnboardingFieldProps extends TextInputProps {
  label: string;
  helper?: string;
  error?: string;
  ref?: Ref<TextInput>;
}

export const OnboardingField = ({ label, helper, error, ref, ...props }: OnboardingFieldProps) => (
  <FormField label={label} helper={helper} error={error} className="mx-0 mt-0">
    <Input ref={ref} accessibilityLabel={label} {...props} />
  </FormField>
);
