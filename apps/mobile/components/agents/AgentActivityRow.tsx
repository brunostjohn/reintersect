import type { LucideIcon } from "lucide-react-native";
import type { ReactNode } from "react";
import type { LabelSegment } from "@/lib/agents/types";
import { Text } from "@reintersect/ui-react-native";
import { ChevronDown, ChevronRight } from "lucide-react-native";
import { useState } from "react";
import { Text as InlineText, Pressable, View } from "react-native";
import { Icon } from "@/components/native/Icon";
import { withoutOrphan } from "@/lib/agents/activityLabels";

const HIT_SLOP = { top: 6, bottom: 6 };

export interface AgentActivityRowProps {
  icon: LucideIcon;
  title: string;
  parts?: readonly LabelSegment[];
  failed?: boolean;
  leading?: ReactNode;
  aside?: ReactNode;
  testID?: string;
  children?: ReactNode;
}

const SEGMENT_CLASSES: Readonly<Record<LabelSegment["kind"], string | undefined>> = {
  text: undefined,
  subject: "font-[Menlo] text-[13px] text-foreground/90",
  phrase: "text-foreground/90",
};

const LabelText = ({ parts }: { parts: readonly LabelSegment[] }) =>
  parts.map((segment, index) => (
    // biome-ignore lint/suspicious/noArrayIndexKey: label segments are positional
    <InlineText key={index} className={SEGMENT_CLASSES[segment.kind]}>
      {index === parts.length - 1 ? withoutOrphan(segment.text) : segment.text}
    </InlineText>
  ));

export const AgentActivityRow = ({
  icon,
  title,
  parts,
  failed = false,
  leading,
  aside,
  testID,
  children,
}: AgentActivityRowProps) => {
  const [expanded, setExpanded] = useState(false);
  const expandable = children !== undefined && children !== null && children !== false;
  const trailing =
    aside === undefined || aside === null ? null : <View className="mt-1 mb-1 pl-6">{aside}</View>;
  const header = (
    <View className="min-h-8 flex-row items-start gap-2 py-1.5">
      <View className="h-5 justify-center">
        {leading ?? <Icon icon={icon} size={16} tone={failed ? "destructive" : "secondary"} />}
      </View>
      <Text
        className={
          failed
            ? "shrink text-destructive text-subhead"
            : "shrink text-muted-foreground text-subhead"
        }
      >
        {parts === undefined ? withoutOrphan(title) : <LabelText parts={parts} />}
      </Text>
      {expandable ? (
        <View className="h-5 justify-center">
          <Icon icon={expanded ? ChevronDown : ChevronRight} size={12} tone="tertiary" />
        </View>
      ) : null}
    </View>
  );

  if (!expandable)
    return (
      <View testID={testID} className="py-0.5">
        {header}
        {trailing}
      </View>
    );
  return (
    <View testID={testID} className="py-0.5">
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={title}
        accessibilityState={{ expanded }}
        hitSlop={HIT_SLOP}
        onPress={() => setExpanded((current) => !current)}
        className="active:opacity-60"
      >
        {header}
      </Pressable>
      {expanded ? <View className="mt-1 mb-2 gap-2 pl-6">{children}</View> : null}
      {trailing}
    </View>
  );
};
