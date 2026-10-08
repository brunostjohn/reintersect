import type { ReactNode } from "react";
import type { MentionNodeAttrs } from "#isomorphic/mention/types.ts";
import type { NodeRendererProps } from "./types";
import { Text } from "@reintersect/ui-react-native";
import { Match } from "effect";
import { CircleAlert, CircleHelp, LockKeyhole } from "lucide-react-native";
import { View } from "react-native";
import { ChipEmoji, ChipGlyph, InlineChip } from "./chip";
import { ChipTrail } from "./chipTrail";
import { useTiptapContentOptions } from "./context";
import { ContentIcon } from "./symbol";

export type MentionChipStatus = "available" | "unavailable" | "error" | "unknown";

const MentionStatusIcon = ({ status }: { status: MentionChipStatus }) =>
  Match.value(status).pipe(
    Match.when("unavailable", () => <ContentIcon icon={LockKeyhole} size={12} tone="secondary" />),
    Match.when("error", () => <ContentIcon icon={CircleAlert} size={12} tone="destructive" />),
    Match.when("unknown", () => <ContentIcon icon={CircleHelp} size={12} tone="secondary" />),
    Match.orElse(() => null),
  );

export interface MentionChipProps {
  attrs: MentionNodeAttrs;
  label: string;
  leading: ReactNode;
  status?: MentionChipStatus;
}

export const MentionChip = ({ attrs, label, leading, status = "available" }: MentionChipProps) => {
  const { onPressMention, highlightMemberId } = useTiptapContentOptions();
  const highlighted =
    attrs.itemType === "person" && attrs.id !== null && attrs.id === highlightMemberId;

  return (
    <InlineChip
      label={label}
      leading={leading}
      trailing={<MentionStatusIcon status={status} />}
      highlighted={highlighted}
      onPress={onPressMention && status === "available" ? () => onPressMention(attrs) : undefined}
    />
  );
};

const PersonPlaceholder = () => (
  <ChipGlyph>
    <View className="size-3.5 rounded-full bg-muted" />
  </ChipGlyph>
);

const UnknownGlyph = () => (
  <ChipGlyph className="rounded-md bg-muted">
    <Text className="font-semibold text-[9px] text-muted-foreground leading-[14px]">?</Text>
  </ChipGlyph>
);

export const mentionFallbackLeading = (attrs: MentionNodeAttrs) =>
  Match.value(attrs.itemType).pipe(
    Match.whenOr("circle", "post", () => <ChipEmoji emoji={attrs.emoji ?? "#"} />),
    Match.whenOr("person", "agentConversation", "reintersect", () => <PersonPlaceholder />),
    Match.orElse(() => <UnknownGlyph />),
  );

export const mentionFallbackLabel = (attrs: MentionNodeAttrs) => {
  const label = attrs.text ?? attrs.id ?? "";

  return attrs.itemType === "post" ? (label.split(" > ").at(-1) ?? label) : label;
};

const KNOWN_TYPES: ReadonlySet<string> = new Set([
  "person",
  "circle",
  "post",
  "agentConversation",
  "reintersect",
]);

export const StaticMention = ({ attrs }: { attrs: MentionNodeAttrs }) => (
  <MentionChip
    attrs={attrs}
    label={mentionFallbackLabel(attrs)}
    leading={mentionFallbackLeading(attrs)}
    status={KNOWN_TYPES.has(attrs.itemType) ? "available" : "unknown"}
  />
);

export const MentionNode = ({ node, parent }: NodeRendererProps) => {
  const { renderMention } = useTiptapContentOptions();
  const attrs = node.attrs as unknown as MentionNodeAttrs;

  return (
    <ChipTrail node={node} parent={parent}>
      {renderMention ? renderMention(attrs) : <StaticMention attrs={attrs} />}
    </ChipTrail>
  );
};
