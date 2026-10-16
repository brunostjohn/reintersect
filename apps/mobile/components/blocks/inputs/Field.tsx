import type { ReactNode } from "react";
import { cn, Text } from "@reintersect/ui-react-native";
import { Pressable, View } from "react-native";
import {
  BlockLabel,
  LabelRevealContext,
  useLabelReveal,
} from "@/components/blocks/core/BlockLabel";

export const FIELD_HINT_CLASS = "text-xs text-muted-foreground leading-[17px]";

const FIELD_LABEL_CLASS = "font-medium text-[13px] text-foreground leading-[17px]";

export interface FieldLabelProps {
  readonly label: string;
  readonly className?: string;
}

export const FieldLabel = ({ label, className }: FieldLabelProps) => (
  <BlockLabel
    labelRole="field"
    text={label}
    className={FIELD_LABEL_CLASS}
    boxClassName={cn("shrink", className)}
  />
);

export interface FieldDescriptionProps {
  readonly text: string;
  readonly className?: string;
}

export const FieldDescription = ({ text, className }: FieldDescriptionProps) => (
  <BlockLabel
    labelRole="description"
    text={text}
    className={FIELD_HINT_CLASS}
    boxClassName={cn("shrink", className)}
  />
);

export interface FieldErrorProps {
  readonly error: string | undefined;
  readonly className?: string;
}

export const FieldError = ({ error, className }: FieldErrorProps) =>
  error === undefined ? null : (
    <Text
      accessibilityLiveRegion="polite"
      className={cn("text-destructive text-xs leading-[17px]", className)}
    >
      {error}
    </Text>
  );

export interface ControlBoxProps {
  readonly label: string;
  readonly text: string | undefined;
  readonly placeholder: string;
  readonly disabled: boolean;
  readonly invalid: boolean;
  readonly expanded?: boolean;
  readonly leading?: ReactNode;
  readonly trailing?: ReactNode;
  readonly onPress?: () => void;
}

export const ControlBox = ({
  label,
  text,
  placeholder,
  disabled,
  invalid,
  expanded,
  leading,
  trailing,
  onPress,
}: ControlBoxProps) => {
  const { reveal, onLongPress } = useLabelReveal();
  const className = cn(
    "min-h-10 min-w-0 flex-row items-center gap-2 rounded-md border px-2.5 py-1.5",
    invalid ? "border-destructive" : "border-input",
    expanded && "bg-foreground/[0.05]",
    disabled && "opacity-50",
  );
  const accessibility = {
    accessibilityRole: "button",
    accessibilityLabel: label,
    accessibilityValue: { text: text ?? placeholder },
    accessibilityState: { disabled, expanded },
  } as const;
  const body = (
    <>
      {leading}
      <BlockLabel
        labelRole="option"
        text={text ?? placeholder}
        className={cn(
          "font-sans text-[16px] tabular-nums",
          text === undefined ? "text-muted-foreground" : "text-foreground",
        )}
      />
      {trailing === undefined ? null : <View className="ml-auto">{trailing}</View>}
    </>
  );

  return (
    <LabelRevealContext value={disabled ? undefined : reveal}>
      {onPress ? (
        <Pressable
          {...accessibility}
          disabled={disabled}
          onPress={onPress}
          onLongPress={onLongPress}
          className={cn(className, "active:bg-foreground/[0.05]")}
        >
          {body}
        </Pressable>
      ) : (
        <View {...accessibility} accessible className={className}>
          {body}
        </View>
      )}
    </LabelRevealContext>
  );
};
