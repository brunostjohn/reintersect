import type { NodeRendererProps } from "@reintersect/tiptap/react-native";
import type { ReactNode } from "react";
import { SectionAttrsSchema } from "@reintersect/tiptap/isomorphic/blockUi";
import { lenientAttrs } from "@reintersect/tiptap/isomorphic/blockUiView";
import { ChevronDown } from "lucide-react-native";
import { useState } from "react";
import { Pressable, View } from "react-native";
import {
  BlockLabel,
  LabelRevealContext,
  useLabelReveal,
} from "@/components/blocks/core/BlockLabel";
import { useBlockSections, useHeadingLevels } from "@/components/blocks/core/context";
import { FlowChildren, useFlowEntries } from "@/components/blocks/core/FlowChildren";
import { BLOCK_UI_TYPE } from "@/components/blocks/core/type";
import { Icon } from "@/components/native/Icon";

const OPEN_CHEVRON = { transform: [{ rotate: "180deg" }] };

const CLOSED_CHEVRON = { transform: [{ rotate: "0deg" }] };

interface SummaryProps {
  readonly title: string;
  readonly heading: number;
  readonly open: boolean;
  readonly onToggle: () => void;
}

const SectionSummary = ({ title, heading, open, onToggle }: SummaryProps) => {
  const { reveal, onLongPress } = useLabelReveal();

  return (
    <LabelRevealContext value={reveal}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={title}
        accessibilityState={{ expanded: open }}
        hitSlop={10}
        onPress={onToggle}
        onLongPress={onLongPress}
        className="max-w-full flex-row items-center gap-1.5 self-start active:opacity-70"
      >
        <BlockLabel
          labelRole="title"
          text={title}
          heading={heading}
          className={BLOCK_UI_TYPE.sectionTitle}
        />
        <View style={open ? OPEN_CHEVRON : CLOSED_CHEVRON}>
          <Icon icon={ChevronDown} size={14} tone="secondary" />
        </View>
      </Pressable>
    </LabelRevealContext>
  );
};

interface SectionContentProps {
  readonly title: string | undefined;
  readonly collapsible: boolean;
  readonly open: boolean;
  readonly onToggle: () => void;
  readonly children: ReactNode;
}

const SectionContent = ({ title, collapsible, open, onToggle, children }: SectionContentProps) => {
  const levels = useHeadingLevels();

  if (collapsible && title) {
    return (
      <>
        <SectionSummary title={title} heading={levels.section} open={open} onToggle={onToggle} />
        {open ? <View className="mt-2 min-w-0">{children}</View> : null}
      </>
    );
  }

  if (collapsible) return open ? children : null;

  return (
    <>
      {title ? (
        <BlockLabel
          labelRole="title"
          text={title}
          heading={levels.section}
          className={BLOCK_UI_TYPE.sectionTitle}
          boxClassName="mb-2 min-w-0"
        />
      ) : null}
      {children}
    </>
  );
};

export const SectionNode = ({ node, children }: NodeRendererProps) => {
  const { handle, title, collapsed } = lenientAttrs(SectionAttrsSchema, node.attrs);
  const sections = useBlockSections();
  const entries = useFlowEntries(node);
  const [localOpen, setLocalOpen] = useState<boolean>();
  const shared = handle === undefined ? undefined : sections.isOpen(handle);
  const open = shared ?? localOpen ?? collapsed !== true;

  const setOpen = (next: boolean) => {
    setLocalOpen(next);
    if (handle !== undefined) sections.setOpen(handle, next);
  };

  return (
    <View className="min-w-0">
      <SectionContent
        title={title}
        collapsible={collapsed !== undefined || handle !== undefined}
        open={open}
        onToggle={() => setOpen(!open)}
      >
        <FlowChildren entries={entries}>{children}</FlowChildren>
      </SectionContent>
    </View>
  );
};
