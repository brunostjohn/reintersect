import type { LucideIcon } from "lucide-react-native";
import type { ReactNode } from "react";
import type { LabelSegment } from "@/lib/agents/types";
import { Text } from "@reintersect/ui-react-native";
import { ChevronRight } from "lucide-react-native";
import { Text as InlineText, Pressable, View } from "react-native";
import { ChainRail, ChainStepDetail } from "@/components/agents/chain/ChainRail";
import { ChainReveal } from "@/components/agents/chain/ChainReveal";
import { ToggleChevron } from "@/components/agents/chain/ToggleChevron";
import { Icon } from "@/components/native/Icon";
import { withoutOrphan } from "@/lib/agents/activityLabels";
import { useListRowKey, useRowOwnedState } from "@/lib/lists/listRowKey";

const HIT_SLOP = { top: 6, bottom: 6 };

export interface AgentActivityRowProps {
  icon: LucideIcon;
  title: string;
  parts?: readonly LabelSegment[];
  failed?: boolean;
  leading?: ReactNode;
  aside?: ReactNode;
  footnote?: ReactNode;
  testID?: string;
  children?: ReactNode;
}

const SEGMENT_CLASSES: Readonly<Record<LabelSegment["kind"], string | undefined>> = {
  text: undefined,
  subject: "font-[Menlo] text-[13px] text-foreground/90",
  phrase: "text-foreground/90",
};

const isShown = (node: ReactNode) => node !== undefined && node !== null && node !== false;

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
  footnote,
  testID,
  children,
}: AgentActivityRowProps) => {
  const rowKey = useListRowKey();
  const [expanded, setExpanded] = useRowOwnedState(false);
  const expandable = isShown(children);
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
        <ToggleChevron
          open={expanded}
          icon={ChevronRight}
          size={12}
          tone="tertiary"
          openTurn="90deg"
        />
      ) : null}
    </View>
  );

  return (
    <View testID={testID} className="py-0.5">
      <ChainRail />
      {expandable ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={title}
          accessibilityState={{ expanded }}
          hitSlop={HIT_SLOP}
          onPress={() => setExpanded(!expanded)}
          className="active:opacity-60"
        >
          {header}
        </Pressable>
      ) : (
        header
      )}
      <ChainStepDetail>
        {expandable ? (
          <ChainReveal key={rowKey} open={expanded}>
            <View className="mt-1 mb-2 gap-2 pl-6">{children}</View>
          </ChainReveal>
        ) : null}
        {isShown(aside) ? <View className="mt-1 mb-1 pl-6">{aside}</View> : null}
        {isShown(footnote) ? <View className="-mt-0.5 pl-6">{footnote}</View> : null}
      </ChainStepDetail>
    </View>
  );
};
