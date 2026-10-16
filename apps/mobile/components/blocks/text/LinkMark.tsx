import type { MarkRendererProps } from "@reintersect/tiptap/react-native";
import { LinkMark } from "@reintersect/tiptap/react-native";
import { cn } from "@reintersect/ui-react-native";
import { Text as InlineText } from "react-native";
import { useInert } from "@/components/blocks/core/inert";
import { TONE_CLASSES } from "@/components/blocks/core/tones";

export const BlockLinkMark = (props: MarkRendererProps) =>
  useInert() ? (
    <InlineText className={cn(TONE_CLASSES.info.ink, "underline")}>{props.children}</InlineText>
  ) : (
    <LinkMark {...props} />
  );
