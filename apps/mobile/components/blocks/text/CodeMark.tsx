import type { MarkRendererProps } from "@reintersect/tiptap/react-native";
import { CodeMark, MONO_FONT_CLASS } from "@reintersect/tiptap/react-native";
import { cn, Text } from "@reintersect/ui-react-native";
import { createContext, useContext } from "react";
import { Text as InlineText, View } from "react-native";
import { InlineBox } from "@/components/blocks/core/InlineBox";

const CODE_CHIP_MAX_LENGTH = 32;

export const CodeChipContext = createContext(true);

export const BlockCodeMark = (props: MarkRendererProps) => {
  const chipped = useContext(CodeChipContext);
  const code = props.node.text ?? "";

  if (!chipped) return <InlineText className={MONO_FONT_CLASS}>{props.children}</InlineText>;
  if (code.length > CODE_CHIP_MAX_LENGTH) return <CodeMark {...props} />;

  return (
    <InlineBox>
      <View className="h-[19px] justify-center rounded-md border border-card-foreground/10 bg-muted/60 px-1">
        <Text numberOfLines={1} className={cn("text-[12px] leading-[15px]", MONO_FONT_CLASS)}>
          {code}
        </Text>
      </View>
    </InlineBox>
  );
};
