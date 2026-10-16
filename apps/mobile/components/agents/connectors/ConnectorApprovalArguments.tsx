import { m } from "@reintersect/copy/messages";
import { Text } from "@reintersect/ui-react-native";
import { useState } from "react";
import { Pressable, View } from "react-native";

const VISIBLE_ARGUMENTS = 6;

const VALUE_LINES = 4;

const LONG_VALUE_CHARS = 180;

const isLongValue = (value: string) =>
  value.length > LONG_VALUE_CHARS || value.split("\n").length > VALUE_LINES;

interface ApprovalArgument {
  readonly label: string;
  readonly value: string;
}

export interface ConnectorApprovalArgumentsProps {
  entries: readonly ApprovalArgument[];
}

export const ConnectorApprovalArguments = ({ entries }: ConnectorApprovalArgumentsProps) => {
  const [expanded, setExpanded] = useState(false);
  const hidden = entries.length - VISIBLE_ARGUMENTS;
  const shown = expanded ? entries : entries.slice(0, VISIBLE_ARGUMENTS);
  const collapsible = hidden > 0 || entries.some(({ value }) => isLongValue(value));
  const moreLabel =
    hidden > 0 ? m.agent_approvals_more_arguments({ count: hidden }) : m.agent_approvals_show_all();

  return (
    <View
      accessibilityLabel={m.agent_approvals_arguments_label()}
      className="gap-2 rounded-xl bg-background/60 px-3 py-2.5"
    >
      {shown.map((entry, index) => (
        // biome-ignore lint/suspicious/noArrayIndexKey: argument labels can repeat
        <View key={`${entry.label}-${index}`} className="gap-0.5">
          <Text className="text-caption1 text-muted-foreground">{entry.label}</Text>
          <Text
            numberOfLines={expanded ? undefined : VALUE_LINES}
            className="font-[Menlo] text-caption1 text-foreground"
          >
            {entry.value}
          </Text>
        </View>
      ))}
      {collapsible ? (
        <Pressable
          accessibilityRole="button"
          hitSlop={8}
          onPress={() => setExpanded((current) => !current)}
          className="self-start active:opacity-60"
        >
          <Text className="text-footnote text-foreground underline">
            {expanded ? m.agent_approvals_show_less() : moreLabel}
          </Text>
        </Pressable>
      ) : null}
    </View>
  );
};
