import { m } from "@reintersect/copy/messages";
import { Text } from "@reintersect/ui-react-native";
import { Array as Arr, Predicate } from "effect";
import { View } from "react-native";

const VALUE_LIMIT = 280;

type Primitive = string | number | boolean;

const isPrimitive = (value: unknown): value is Primitive =>
  Predicate.isString(value) || Predicate.isNumber(value) || Predicate.isBoolean(value);

const clip = (value: string) =>
  value.length > VALUE_LIMIT ? `${value.slice(0, VALUE_LIMIT).trimEnd()}…` : value;

const ITEM_LIMIT = 4;

const itemText = (item: unknown) => {
  if (isPrimitive(item)) return String(item);
  if (!Predicate.isRecord(item)) return null;
  return Object.values(item).find(
    (entry): entry is string => Predicate.isString(entry) && entry.trim().length > 0,
  );
};

const describeList = (items: readonly unknown[]) => {
  const texts = items.flatMap((item) => {
    const text = itemText(item);
    return text ? [clip(text)] : [];
  });
  if (texts.length === 0) return m.mobile_agent_tool_items({ count: items.length });
  const shown = texts.slice(0, ITEM_LIMIT).join("\n");
  return texts.length > ITEM_LIMIT ? `${shown}\n…` : shown;
};

const describe = (value: unknown): string | null => {
  if (isPrimitive(value)) return clip(String(value));
  if (Arr.isArray(value)) return value.length === 0 ? null : describeList(value);
  return null;
};

interface Field {
  readonly key: string;
  readonly label: string;
  readonly text: string;
}

const CASE_BOUNDARY = /([a-z0-9])([A-Z])/gu;
const SEPARATORS = /[_-]+/gu;

const fieldLabel = (key: string) => {
  const words = key.replace(CASE_BOUNDARY, "$1 $2").replace(SEPARATORS, " ").trim().toLowerCase();
  return `${words.charAt(0).toUpperCase()}${words.slice(1)}`;
};

const fieldsOf = (value: unknown, prefix = ""): Field[] => {
  if (!Predicate.isRecord(value)) return [];
  return Object.entries(value).flatMap(([key, entry]) => {
    if (prefix === "" && Predicate.isRecord(entry) && !Arr.isArray(entry)) {
      return fieldsOf(entry, `${key}.`);
    }
    const text = describe(entry);
    return text === null || text === ""
      ? []
      : [{ key: `${prefix}${key}`, label: fieldLabel(key), text }];
  });
};

interface FieldListProps {
  readonly label: string;
  readonly value: unknown;
}

const FieldList = ({ label, value }: FieldListProps) => {
  const text = isPrimitive(value) ? clip(String(value)) : null;
  const fields = fieldsOf(value);
  if (text === null && fields.length === 0) return null;

  return (
    <View className="gap-1.5 rounded-xl bg-muted px-3 py-2.5">
      <Text className="font-medium text-caption1 text-foreground">{label}</Text>
      {text === null ? null : <Text className="text-footnote">{text}</Text>}
      {fields.map(({ key, label: fieldName, text: fieldText }) => (
        <View key={key}>
          <Text className="text-caption2 text-muted-foreground">{fieldName}</Text>
          <Text className="text-footnote">{fieldText}</Text>
        </View>
      ))}
    </View>
  );
};

export interface AgentToolGenericDetailProps {
  readonly input: unknown;
  readonly output: unknown;
}

const hasFields = (value: unknown) => isPrimitive(value) || fieldsOf(value).length > 0;

export const hasGenericToolDetail = ({ input, output }: AgentToolGenericDetailProps) =>
  hasFields(input) || hasFields(output);

export const AgentToolGenericDetail = ({ input, output }: AgentToolGenericDetailProps) => (
  <>
    <FieldList label={m.common_labels_input()} value={input} />
    <FieldList label={m.ui_label_output()} value={output} />
  </>
);
