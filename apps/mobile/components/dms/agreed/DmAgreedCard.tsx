import type { CitedMessage } from "@/components/chat/model/types";
import { m } from "@reintersect/copy/messages";
import { useQuery, useZero } from "@reintersect/database/zero/react";
import { Text } from "@reintersect/ui-react-native";
import { mutators, queries } from "@reintersect/zero";
import { Option, pipe } from "effect";
import { Handshake } from "lucide-react-native";
import { memo, useRef, useState } from "react";
import { Pressable, View } from "react-native";
import Animated, { useReducedMotion } from "react-native-reanimated";
import { contentText } from "@/components/chat/model/rowContent";
import { memberAuthor } from "@/components/chat/model/rowLabels";
import { phaseToneColor } from "@/components/chat/rows/statusVisuals";
import { AgreedWhySheet } from "@/components/circleChat/machine/AgreedWhySheet";
import { MachineText } from "@/components/circleChat/machine/MachineText";
import { nudgeArrive, nudgeLeave } from "@/components/circleChat/machine/machineMotion";
import { Icon } from "@/components/native/Icon";
import { useResolvedScheme, useTheme } from "@/hooks/useTheme";
import { useMyMemberId } from "@/lib/member";
import { observeMutation } from "@/lib/optimisticMutation";
import { showToast } from "@/lib/toast";
import { dmAgreed } from "./dmAgreed";

const ICON_SIZE = 18;
const STATEMENT_LINES = 2;
const TOP_ORIGIN = { transformOrigin: "top" };

interface AgreedStatementProps {
  readonly statement: string;
  readonly why: CitedMessage | null;
  readonly onJump: (messageId: string) => void;
}

const AgreedStatement = ({ statement, why, onJump }: AgreedStatementProps) => {
  const [whyOpen, setWhyOpen] = useState(false);
  const text = (
    <MachineText text={statement} numberOfLines={STATEMENT_LINES} className="text-sm leading-5" />
  );

  if (why === null) return text;

  return (
    <>
      <Pressable
        accessibilityRole="button"
        accessibilityHint={m.dm_extras_agreed_why_label()}
        onPress={() => setWhyOpen(true)}
        className="min-w-0 self-start active:opacity-70"
        testID="dmAgreedStatement"
      >
        {text}
      </Pressable>
      <AgreedWhySheet
        open={whyOpen}
        cited={why}
        onClose={() => setWhyOpen(false)}
        onJump={onJump}
      />
    </>
  );
};

export interface DmAgreedCardProps {
  readonly partnerId: string;
  readonly onJumpToMessage: (messageId: string) => void;
}

const DmAgreedCardView = ({ partnerId, onJumpToMessage }: DmAgreedCardProps) => {
  const zero = useZero();
  const viewerId = useMyMemberId();
  const reduceMotion = useReducedMotion();
  const scheme = useResolvedScheme();
  const theme = useTheme();
  const dismissing = useRef(false);
  const [state] = useQuery(queries.dmExtras.pairState({ personId: partnerId }));
  const agreed = dmAgreed(state);
  const evidenceId = agreed?.messageId ?? null;
  const [evidence, evidenceDetails] = useQuery(
    evidenceId !== null &&
      queries.people.oneSingularMessage({ id: evidenceId, personId: partnerId }),
  );
  const awaitingStatement =
    agreed?.statement == null &&
    evidenceId !== null &&
    evidence === undefined &&
    evidenceDetails.type !== "complete";

  if (agreed === null || awaitingStatement) return null;

  const why = pipe(
    Option.fromNullable(evidence),
    Option.filter(({ id }) => id === evidenceId),
    Option.map(
      (message): CitedMessage => ({
        messageId: message.id,
        author: memberAuthor(message.fromMember, { memberId: message.fromMemberId, viewerId }),
        snippet: contentText(message.content),
        at: message.createdAt,
      }),
    ),
    Option.getOrNull,
  );
  const statement = agreed.statement ?? why?.snippet ?? null;

  const dismiss = () => {
    if (dismissing.current) return;

    dismissing.current = true;
    void observeMutation(() =>
      zero.mutate(
        mutators.dm.dismissAgreed({ partnerMemberId: partnerId, dismissedAt: Date.now() }),
      ),
    ).confirmed.then((confirmed) => {
      dismissing.current = false;
      if (!confirmed) showToast({ kind: "error", title: m.dm_extras_agreed_dismiss_failed() });
    });
  };

  return (
    <Animated.View
      entering={nudgeArrive(reduceMotion)}
      exiting={nudgeLeave(reduceMotion)}
      accessibilityLabel={m.dm_extras_agreed_heading()}
      className="px-2 pt-2"
      style={TOP_ORIGIN}
      testID="dmAgreed"
    >
      <View className="flex-row items-center gap-3 rounded-2xl border border-border border-dashed bg-background p-3 shadow-md">
        <View className="size-10 items-center justify-center rounded-full bg-muted">
          <Icon
            icon={Handshake}
            size={ICON_SIZE}
            color={phaseToneColor({
              phase: "agreed",
              scheme,
              mutedForeground: theme.mutedForeground,
            })}
          />
        </View>
        <View className="min-w-0 flex-1 gap-0.5">
          <Text numberOfLines={1} className="font-medium text-muted-foreground text-xs leading-4">
            {m.dm_extras_agreed_heading()}
          </Text>
          {statement === null ? null : (
            <AgreedStatement statement={statement} why={why} onJump={onJumpToMessage} />
          )}
        </View>
        <Pressable
          accessibilityRole="button"
          hitSlop={8}
          onPress={dismiss}
          className="h-8 shrink-0 flex-row items-center rounded-full px-3 active:bg-muted"
          testID="dmAgreedDismiss"
        >
          <Text className="text-[13px] text-muted-foreground">{m.common_actions_dismiss()}</Text>
        </Pressable>
      </View>
    </Animated.View>
  );
};

export const DmAgreedCard = memo(DmAgreedCardView);
