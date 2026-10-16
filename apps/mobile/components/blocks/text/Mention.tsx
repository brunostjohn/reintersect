import type { MentionNodeAttrs } from "@reintersect/tiptap/isomorphic";
import type { NodeRendererProps } from "@reintersect/tiptap/react-native";
import { MentionNode, mentionFallbackLabel } from "@reintersect/tiptap/react-native";
import { Text as InlineText } from "react-native";
import { useInert } from "@/components/blocks/core/inert";

export const BlockMentionNode = (props: NodeRendererProps) =>
  useInert() ? (
    <InlineText className="font-medium">
      {mentionFallbackLabel(props.node.attrs as unknown as MentionNodeAttrs)}
    </InlineText>
  ) : (
    <MentionNode {...props} />
  );
