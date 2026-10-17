import type { AgreedNudge } from "@/components/chat/model/cardTypes";
import type { MachineActions } from "./types";
import { m } from "@reintersect/copy/messages";
import { Text } from "@reintersect/ui-react-native";
import { Handshake } from "lucide-react-native";
import { memo, useState } from "react";
import { Pressable, View } from "react-native";
import Animated, { useReducedMotion } from "react-native-reanimated";
import { phaseToneColor } from "@/components/chat/rows/statusVisuals";
import { useCircleWritable } from "@/components/connect/circleConnectionContext";
import { Icon } from "@/components/native/Icon";
import { Presence } from "@/components/native/Presence";
import { presenceFadeOut, presenceScaleIn } from "@/components/native/presenceMotion";
import { useResolvedScheme, useTheme } from "@/hooks/useTheme";
import { AgreedNudgeActions } from "./AgreedNudgeActions";
import { AgreedNudgeMore } from "./AgreedNudgeMore";
import { AgreedWhySheet } from "./AgreedWhySheet";
import { MachineText } from "./MachineText";
import { nudgeReveal } from "./machineMotion";
import { useAgreedNudges } from "./useAgreedNudges";

const GLYPH_SIZE = 14;
const STATEMENT_LINES = 2;

export interface AgreedNudgeCardProps {
  actions: MachineActions;
}

interface NudgeView {
  readonly nudge: AgreedNudge;
  readonly others: ReadonlyArray<AgreedNudge>;
  readonly writing: boolean;
}

interface NudgeStatementProps {
  nudge: AgreedNudge;
  onJump: (messageId: string) => void;
}

const NudgeStatement = ({ nudge, onJump }: NudgeStatementProps) => {
  const [whyOpen, setWhyOpen] = useState(false);

  return (
    <>
      <Pressable
        accessibilityRole="button"
        accessibilityHint={m.circle_chat_machine_agreed_why_label()}
        onPress={() => setWhyOpen(true)}
        className="min-w-0 self-start active:opacity-70"
        testID="agreedNudgeStatement"
      >
        {nudge.statement === null ? (
          <Text
            numberOfLines={STATEMENT_LINES}
            className="font-sans text-muted-foreground text-sm leading-5"
          >
            {nudge.why.snippet}
          </Text>
        ) : (
          <MachineText
            text={nudge.statement}
            numberOfLines={STATEMENT_LINES}
            className="text-sm leading-5"
          />
        )}
      </Pressable>
      <AgreedWhySheet
        open={whyOpen}
        cited={nudge.why}
        onClose={() => setWhyOpen(false)}
        onJump={onJump}
      />
    </>
  );
};

const AgreedGlyph = () => {
  const scheme = useResolvedScheme();
  const theme = useTheme();

  return (
    <Icon
      icon={Handshake}
      size={GLYPH_SIZE}
      color={phaseToneColor({ phase: "agreed", scheme, mutedForeground: theme.mutedForeground })}
    />
  );
};

interface NudgeBodyProps {
  view: NudgeView;
  actions: MachineActions;
  onSelect: (postId: string) => void;
  onConfirm: (postId: string) => void;
  onDismiss: (postId: string) => void;
}

const NudgeBody = ({ view, actions, onSelect, onConfirm, onDismiss }: NudgeBodyProps) => {
  const { nudge, others, writing } = view;
  const reduceMotion = useReducedMotion();
  const [initialPostId] = useState(nudge.postId);
  const [switched, setSwitched] = useState(false);
  if (!switched && nudge.postId !== initialPostId) setSwitched(true);
  const reveal = switched ? nudgeReveal : undefined;

  return (
    <View
      accessibilityLabel={m.circle_chat_machine_agreed_region({ title: nudge.title })}
      testID="agreedNudge"
    >
      <View className="px-3 pt-3">
        <View className="h-5 min-w-0 flex-row items-center gap-1.5">
          <AgreedGlyph />
          <Animated.View key={nudge.postId} entering={reveal} className="min-w-0 shrink">
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={m.circle_chat_label_open({ title: nudge.title })}
              hitSlop={{ top: 12, bottom: 2 }}
              onPress={() => actions.openConversation(nudge.postId, "agreed_nudge")}
              className="min-w-0 active:opacity-70"
              testID="agreedNudgeTitle"
            >
              <Text
                numberOfLines={1}
                className="font-medium font-sans text-foreground text-sm leading-5"
              >
                {nudge.title}
              </Text>
            </Pressable>
          </Animated.View>
          {others.length > 0 ? (
            <Animated.View
              entering={presenceScaleIn(reduceMotion)}
              exiting={presenceFadeOut(reduceMotion)}
              className="shrink-0"
            >
              <AgreedNudgeMore others={others} onSelect={onSelect} />
            </Animated.View>
          ) : null}
        </View>
        <Animated.View key={nudge.postId} entering={reveal} className="mt-0.5 min-h-10 min-w-0">
          <NudgeStatement nudge={nudge} onJump={actions.jumpToMessage} />
        </Animated.View>
      </View>
      <View className="mt-1 min-h-8 flex-row flex-wrap items-center justify-between gap-x-2 gap-y-1 px-1">
        <Text
          numberOfLines={1}
          className="shrink pl-2 font-medium font-sans text-muted-foreground text-xs leading-4"
        >
          {m.circle_chat_machine_agreed_heading()}
        </Text>
        <AgreedNudgeActions
          writing={writing}
          onNotYet={() => onDismiss(nudge.postId)}
          onConfirm={() => onConfirm(nudge.postId)}
        />
      </View>
      <View className="mt-1.5 h-px bg-border" />
    </View>
  );
};

const AgreedNudgeCardView = ({ actions }: AgreedNudgeCardProps) => {
  const writable = useCircleWritable();
  const { stack, writing, select, confirm, dismiss } = useAgreedNudges(actions.teamId);
  const live =
    writable && stack.current !== null
      ? { nudge: stack.current, others: stack.others, writing }
      : null;

  return (
    <Presence value={live}>
      {(view) => (
        <NudgeBody
          view={view}
          actions={actions}
          onSelect={select}
          onConfirm={confirm}
          onDismiss={dismiss}
        />
      )}
    </Presence>
  );
};

export const AgreedNudgeCard = memo(AgreedNudgeCardView);
