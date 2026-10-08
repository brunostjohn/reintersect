import type { MdxBlockProps } from "./types";
import { cn, Text } from "@reintersect/ui-react-native";
import { View } from "react-native";
import { mdxChildren, stringAttr } from "./attrs";

const deltaTone = (delta: string) => {
  if (delta.startsWith("+")) return "text-emerald-600 dark:text-emerald-400";
  if (delta.startsWith("-")) return "text-red-600 dark:text-red-400";
  return "text-muted-foreground";
};

export const MdxStats = ({ token }: MdxBlockProps) => {
  const stats = mdxChildren(token, "Stat").flatMap(({ attributes }) => {
    const label = stringAttr(attributes.label) ?? "";
    const value = stringAttr(attributes.value) ?? "";
    return label && value ? [{ label, value, delta: stringAttr(attributes.delta) }] : [];
  });

  return (
    <View className="flex-row flex-wrap gap-2">
      {stats.map(({ label, value, delta }, index) => (
        <View
          // biome-ignore lint/suspicious/noArrayIndexKey: parsed MDX children have no stable identity
          key={index}
          className="min-h-20 min-w-[40%] flex-1 basis-[40%] justify-between rounded-xl border border-border p-3"
        >
          <View className="flex-row items-start justify-between gap-2">
            <Text className="min-w-0 shrink font-medium text-caption1 text-muted-foreground">
              {label}
            </Text>
            {delta ? (
              <Text className={cn("font-medium text-caption1 tabular-nums", deltaTone(delta))}>
                {delta}
              </Text>
            ) : null}
          </View>
          <Text className="pt-2 font-semibold text-title2 tabular-nums tracking-tight">
            {value}
          </Text>
        </View>
      ))}
    </View>
  );
};
