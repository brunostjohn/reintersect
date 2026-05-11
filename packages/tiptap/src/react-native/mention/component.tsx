import type { ReactNodeViewProps } from "@tiptap/react";
import { NodeViewWrapper } from "@tiptap/react";
import { Pressable, Text, View } from "react-native";

export const MentionComponent = (props: ReactNodeViewProps<HTMLLabelElement>) => {
  const increase = () => {
    props.updateAttributes({
      count: props.node.attrs.count + 1,
    });
  };

  return (
    <NodeViewWrapper className="react-component">
      <View>
        <Text>Mention {props.node.attrs.count}</Text>

        <Pressable onPress={increase}>
          <Text>Increase</Text>
        </Pressable>
      </View>
    </NodeViewWrapper>
  );
};
