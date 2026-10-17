import type { MdxBlockProps } from "./types";
import { cn, Text } from "@reintersect/ui-react-native";
import { View } from "react-native";
import { mdxChildren, stringAttr } from "./attrs";
import { stepGroup } from "./blockPath";

export const MdxSteps = ({ token, renderBlocks }: MdxBlockProps) => {
  const steps = mdxChildren(token, "Step");

  return (
    <View>
      {steps.map((step, index) => {
        const title = stringAttr(step.attributes.title);
        const last = index === steps.length - 1;
        return (
          // biome-ignore lint/suspicious/noArrayIndexKey: parsed MDX children have no stable identity
          <View key={index} className="flex-row gap-3">
            <View className="items-center">
              <View className="size-6 items-center justify-center rounded-full border border-border bg-muted">
                <Text className="font-semibold text-caption1 tabular-nums">{index + 1}</Text>
              </View>
              {last ? null : <View className="w-px flex-1 bg-border" />}
            </View>
            <View className={cn("min-w-0 flex-1 gap-1", !last && "pb-4")}>
              {title ? <Text className="font-medium leading-6">{title}</Text> : null}
              {step.tokens.length > 0 ? renderBlocks(step.tokens, "gap-2", stepGroup(index)) : null}
            </View>
          </View>
        );
      })}
    </View>
  );
};
