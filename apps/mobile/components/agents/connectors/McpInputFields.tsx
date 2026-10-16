import type { McpInputChoiceField, McpInputField, McpInputFieldValues } from "@/lib/agents/types";
import { m } from "@reintersect/copy/messages";
import { cn, Input, Text } from "@reintersect/ui-react-native";
import { Predicate } from "effect";
import { Check } from "lucide-react-native";
import { Pressable, Switch, View } from "react-native";
import { Icon } from "@/components/native/Icon";
import { useTheme } from "@/hooks/useTheme";
import { haptics } from "@/lib/haptics";

export interface McpInputFieldsProps {
  fields: readonly McpInputField[];
  values: McpInputFieldValues;
  issues: Readonly<Record<string, string>>;
  onChange: (key: string, value: string | boolean) => void;
}

interface FieldProps {
  field: McpInputField;
  value: string | boolean | undefined;
  issue: string | undefined;
  onChange: (value: string | boolean) => void;
}

const textOf = (value: string | boolean | undefined) => (Predicate.isString(value) ? value : "");

const FieldHeading = ({ field }: { field: McpInputField }) => (
  <View className="min-w-0 shrink gap-0.5">
    <View className="flex-row items-baseline gap-2">
      <Text className="font-medium text-foreground text-subhead">{field.label}</Text>
      {field.required || field.kind === "boolean" ? null : (
        <Text className="text-caption1 text-muted-foreground">
          {m.integration_blocks_props_optional()}
        </Text>
      )}
    </View>
    {field.description ? (
      <Text className="text-footnote text-muted-foreground">{field.description}</Text>
    ) : null}
  </View>
);

const ChoiceOptions = ({
  field,
  value,
  onChange,
}: Pick<FieldProps, "value" | "onChange"> & { field: McpInputChoiceField }) => (
  <View accessibilityRole="radiogroup" accessibilityLabel={field.label} className="gap-1">
    {field.choices.map((choice) => {
      const selected = choice.id === value;

      return (
        <Pressable
          key={choice.id}
          testID={`mcpInputChoice-${field.key}-${choice.id}`}
          accessibilityRole="radio"
          accessibilityState={{ checked: selected }}
          onPress={() => {
            haptics.select();
            onChange(choice.id);
          }}
          className={cn(
            "min-h-11 flex-row items-center gap-3 rounded-xl px-3 active:bg-foreground/[0.06]",
            selected ? "bg-foreground/[0.06]" : "bg-background/60",
          )}
        >
          <Text className="flex-1 text-foreground text-subhead">{choice.label}</Text>
          <View style={{ opacity: selected ? 1 : 0 }}>
            <Icon icon={Check} size={16} tone="label" />
          </View>
        </Pressable>
      );
    })}
  </View>
);

const McpInputFieldRow = ({ field, value, issue, onChange }: FieldProps) => {
  const theme = useTheme();

  if (field.kind === "boolean")
    return (
      <View className="flex-row items-center justify-between gap-3">
        <FieldHeading field={field} />
        <Switch
          testID={`mcpInputToggle-${field.key}`}
          value={value === true}
          accessibilityLabel={field.label}
          trackColor={{ true: theme.primary }}
          onValueChange={(next) => {
            haptics.select();
            onChange(next);
          }}
        />
      </View>
    );

  return (
    <View className="gap-2">
      <FieldHeading field={field} />
      {field.kind === "choice" ? (
        <ChoiceOptions field={field} value={value} onChange={onChange} />
      ) : (
        <Input
          testID={`mcpInputField-${field.key}`}
          accessibilityLabel={field.label}
          value={textOf(value)}
          onChangeText={onChange}
          autoCapitalize="none"
          autoCorrect={field.kind === "text"}
          multiline={field.kind === "text" && field.multiline}
          keyboardType={field.kind === "number" ? "numbers-and-punctuation" : "default"}
          selectionColor={theme.foreground}
          placeholderTextColor={theme.mutedForeground}
          className={cn(
            "bg-background/60",
            field.kind === "text" && field.multiline && "h-auto min-h-24 py-2.5",
            issue !== undefined && "border-destructive",
          )}
        />
      )}
      {issue === undefined ? null : (
        <Text accessibilityRole="alert" className="text-destructive text-footnote">
          {issue}
        </Text>
      )}
    </View>
  );
};

export const McpInputFields = ({ fields, values, issues, onChange }: McpInputFieldsProps) => (
  <View className="gap-4">
    {fields.map((field) => (
      <McpInputFieldRow
        key={field.key}
        field={field}
        value={values[field.key]}
        issue={issues[field.key]}
        onChange={(value) => onChange(field.key, value)}
      />
    ))}
  </View>
);
