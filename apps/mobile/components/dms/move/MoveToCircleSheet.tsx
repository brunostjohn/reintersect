import type { MovePreviewLine } from "@/components/chat/rows/moveRequests";
import { LegendList } from "@legendapp/list/react-native";
import { createId } from "@paralleldrive/cuid2";
import { m } from "@reintersect/copy/messages";
import { useQuery, useZero } from "@reintersect/database/zero/react";
import { Text } from "@reintersect/ui-react-native";
import { mutators, queries } from "@reintersect/zero";
import { DM_MOVE_TITLE_MAX_LENGTH } from "@reintersect/zero/mutations";
import { Array } from "effect";
import { useMemo, useRef, useState } from "react";
import { View } from "react-native";
import { circleLabel } from "@/components/chat/rows/moveRequests";
import { GlassSheet } from "@/components/native/GlassSheet";
import { SheetHeader } from "@/components/native/SheetHeader";
import { TextField } from "@/components/native/TextField";
import { observeMutation } from "@/lib/optimisticMutation";
import { showToast } from "@/lib/toast";
import { MoveCircleOptionRow } from "./MoveCirclePicker";
import { MoveReviewPreview } from "./MoveReviewPreview";
import { defaultMoveTitle } from "./moveSelection";
import { isMoveTarget, moveCirclesStatus } from "./moveTargets";

const MOVE_DETENTS = ["large"] as const;

const LABEL_CLASS = "font-medium text-muted-foreground text-xs leading-4";
const ERROR_CLASS = "text-destructive text-xs";
const GLASS_FIELD = "border-foreground/10 bg-foreground/5";
const LIST_PADDING = { paddingHorizontal: 20, paddingTop: 4, paddingBottom: 32 };
const ROW_ESTIMATE = 40;

interface MoveBodyProps {
  readonly partnerId: string;
  readonly partnerName: string;
  readonly lines: ReadonlyArray<MovePreviewLine>;
  readonly onClose: () => void;
  readonly onSent: () => void;
}

const MoveBody = ({ partnerId, partnerName, lines, onClose, onSent }: MoveBodyProps) => {
  const zero = useZero();
  const [circles, circlesDetails] = useQuery(queries.dmContext.sharedCircles({ partnerId }));
  const [picked, setPicked] = useState<string | null>(null);
  const [title, setTitle] = useState(() => defaultMoveTitle(lines[0]?.text ?? ""));
  const [attempted, setAttempted] = useState(false);
  const submitting = useRef(false);
  const [now] = useState(Date.now);
  const targets = Array.filter(circles, isMoveTarget);
  const onlyTarget = targets.length === 1 ? targets[0] : undefined;
  const selected = targets.find(({ id }) => id === picked) ?? onlyTarget;
  const selectedId = selected?.id;
  const rowInputs = useMemo(() => ({ selectedId, circles }), [selectedId, circles]);
  const untitled = title.trim() === "";
  const status = moveCirclesStatus({
    targets: targets.length,
    failed: circlesDetails.type === "error",
    complete: circlesDetails.type === "complete",
  });

  const submit = () => {
    setAttempted(true);
    if (selected === undefined || untitled || submitting.current) return;

    submitting.current = true;
    const outcome = observeMutation(() =>
      zero.mutate(
        mutators.dm.requestMove({
          id: createId(),
          partnerMemberId: partnerId,
          teamId: selected.id,
          messageIds: Array.map(lines, ({ messageId }) => messageId),
          title: title.trim(),
          systemMessageId: createId(),
          conversationId: createId(),
          reverseConversationId: createId(),
          createdAt: Date.now(),
        }),
      ),
    );

    void outcome.applied.then((applied) => {
      submitting.current = false;
      if (applied) onSent();
    });
    void outcome.confirmed.then((confirmed) => {
      if (!confirmed) showToast({ kind: "error", title: m.dm_extras_move_request_failed() });
    });
  };

  const description = () => {
    if (status === "error") return m.dm_extras_move_circles_failed();
    if (status === "empty") {
      return partnerName
        ? m.dm_extras_move_no_circles({ name: partnerName })
        : m.dm_extras_move_no_circles_unnamed();
    }

    return partnerName
      ? m.dm_extras_move_dialog_description({ name: partnerName })
      : m.dm_extras_move_dialog_description_unnamed();
  };

  const notice = () => {
    if (selected === undefined) return "";

    return partnerName
      ? m.dm_extras_move_notice({ name: partnerName, circle: circleLabel(selected) })
      : m.dm_extras_move_notice_unnamed({ circle: circleLabel(selected) });
  };

  return (
    <View className="flex-1">
      <SheetHeader
        title={m.dm_extras_move_dialog_title()}
        cancel={{ label: m.common_actions_cancel(), onPress: onClose, testID: "dmMoveCancel" }}
        confirm={
          status === "ready"
            ? {
                label: m.dm_extras_move_submit(),
                icon: "send",
                onPress: submit,
                testID: "dmMoveSubmit",
              }
            : undefined
        }
      />
      <LegendList
        data={status === "ready" ? targets : []}
        extraData={rowInputs}
        keyExtractor={(circle) => circle.id}
        estimatedItemSize={ROW_ESTIMATE}
        recycleItems
        keyboardShouldPersistTaps="handled"
        automaticallyAdjustKeyboardInsets
        contentContainerStyle={LIST_PADDING}
        testID={`dmMoveSheet-${status}`}
        ListHeaderComponent={
          <View className="gap-4 pb-1.5">
            <Text
              accessibilityRole={status === "error" ? "alert" : undefined}
              className="text-muted-foreground text-sm leading-5"
            >
              {description()}
            </Text>
            {status === "ready" ? (
              <Text testID="dmMoveCircles" className={LABEL_CLASS}>
                {m.dm_extras_move_circle_label()}
              </Text>
            ) : null}
          </View>
        }
        renderItem={({ item, index }) => (
          <MoveCircleOptionRow
            circle={item}
            selected={item.id === selectedId}
            first={index === 0}
            last={index === targets.length - 1}
            onSelect={setPicked}
          />
        )}
        ListFooterComponent={
          status === "ready" ? (
            <View>
              {attempted && selected === undefined ? (
                <Text accessibilityRole="alert" className={`${ERROR_CLASS} pt-1.5`}>
                  {m.dm_extras_move_circle_required()}
                </Text>
              ) : null}
              <View className="gap-4 pt-4">
                <View className="gap-1.5">
                  <Text className={LABEL_CLASS}>{m.dm_extras_move_title_label()}</Text>
                  <TextField
                    testID="dmMoveTitle"
                    containerClassName={GLASS_FIELD}
                    value={title}
                    onChangeText={setTitle}
                    maxLength={DM_MOVE_TITLE_MAX_LENGTH}
                    placeholder={m.dm_extras_move_title_placeholder()}
                    accessibilityLabel={m.dm_extras_move_title_label()}
                    invalid={attempted && untitled}
                    autoCorrect={false}
                    returnKeyType="done"
                    enterKeyHint="done"
                  />
                  {attempted && untitled ? (
                    <Text accessibilityRole="alert" className={ERROR_CLASS}>
                      {m.dm_extras_move_title_required()}
                    </Text>
                  ) : null}
                </View>
                <View className="gap-1.5">
                  <View className="flex-row items-center justify-between gap-2">
                    <Text className={LABEL_CLASS}>{m.dm_extras_move_preview_label()}</Text>
                    <Text className="text-muted-foreground text-xs leading-4 tabular-nums">
                      {m.common_counts_messages({ count: lines.length })}
                    </Text>
                  </View>
                  <View className="rounded-xl border border-border/70 bg-muted/30 p-3">
                    <MoveReviewPreview lines={lines} now={now} />
                  </View>
                </View>
                <Text
                  accessibilityLiveRegion="polite"
                  className="min-h-4 text-muted-foreground text-xs leading-4"
                  testID="dmMoveNotice"
                >
                  {notice()}
                </Text>
              </View>
            </View>
          ) : null
        }
      />
    </View>
  );
};

export interface MoveToCircleSheetProps extends MoveBodyProps {
  readonly open: boolean;
}

export const MoveToCircleSheet = ({ open, onClose, ...body }: MoveToCircleSheetProps) => (
  <GlassSheet open={open} onClose={onClose} detents={MOVE_DETENTS} testID="dmMoveSheet">
    <MoveBody {...body} onClose={onClose} />
  </GlassSheet>
);
