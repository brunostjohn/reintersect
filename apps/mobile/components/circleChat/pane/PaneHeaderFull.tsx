import type { PublicLinkSource } from "@reintersect/effect/publicLinks";
import type { ReactNode } from "react";
import type { ConversationCard, StatusHistoryItem } from "@/components/chat/model/cardTypes";
import type { PaneWhy } from "./paneContext";
import type { PaneAgreement, PaneDecision } from "./paneRows";
import { m } from "@reintersect/copy/messages";
import { Pressable, View } from "react-native";
import { SmartLine } from "@/components/circleChat/views/shared/SmartLine";
import { useOptionalPost } from "@/components/posts/postContext";
import { PublicLinkChip } from "@/components/publicLinks/PublicLinkChip";
import { PaneDecisionJump } from "./PaneDecisionJump";
import { PaneDecisionRun } from "./PaneDecisionRun";
import { PanePeople } from "./PanePeople";
import { PaneSections } from "./PaneSections";
import { PaneStatusHistory } from "./PaneStatusHistory";
import { PaneStatusSlot } from "./PaneStatusSlot";
import { PaneTitle } from "./PaneTitle";
import { panePeople } from "./paneRows";
import { usePaneSectionsSettled } from "./usePaneSectionCounts";

const SMART_LINE_CLASS = "text-[13px] leading-5";
const TITLE_CLASS = "font-semibold text-[15px] leading-5";

export interface PaneHeaderFullProps {
  card: ConversationCard;
  history: ReadonlyArray<StatusHistoryItem>;
  agreement: PaneAgreement | null;
  decision: PaneDecision | null;
  decisionJump: (() => void) | null;
  publicSource: PublicLinkSource | undefined;
  teamSlug: string;
  writable: boolean;
  reason?: ReactNode;
  preview?: boolean;
  revealCallId?: string;
  onBlockLayout?: (bottom: number) => void;
  onJump: (messageId: string) => void;
  onWhy: (why: PaneWhy) => void;
  onRename?: () => void;
}

export const PaneHeaderFull = ({
  card,
  history,
  agreement,
  decision,
  decisionJump,
  publicSource,
  teamSlug,
  writable,
  reason,
  preview = false,
  revealCallId,
  onBlockLayout,
  onJump,
  onWhy,
  onRename,
}: PaneHeaderFullProps) => {
  const post = useOptionalPost();
  const sectionsSettled = usePaneSectionsSettled(preview ? undefined : post);
  const settled = post !== undefined && !preview && sectionsSettled;
  const decided = decision !== null && card.status.phase === "decided";
  const showHistory = history.length > (decided ? 0 : 1);
  const why = card.whereStandsWhy;
  const smartLine = (
    <SmartLine
      text={card.whereStands}
      pending={card.linePending}
      lines={0}
      className={SMART_LINE_CLASS}
    />
  );

  return (
    <View className="gap-2 border-border/70 border-b px-4 pt-2.5 pb-3" testID="paneHeader">
      <View
        onLayout={({ nativeEvent: { layout } }) =>
          onBlockLayout?.(Math.ceil(layout.y + layout.height))
        }
        className="min-w-0 gap-2"
        testID="paneHeaderBlock"
      >
        <View className="min-w-0 gap-1.5">
          <View className="min-w-0 flex-row items-center gap-2">
            {writable && onRename !== undefined ? (
              <Pressable
                accessibilityRole="button"
                accessibilityHint={m.common_actions_rename()}
                onPress={onRename}
                className="-mx-1.5 -my-1 min-w-0 flex-1 rounded-md px-1.5 py-1 active:bg-muted/50"
                testID="paneTitleRename"
              >
                <PaneTitle card={card} lines={2} className={TITLE_CLASS} />
              </Pressable>
            ) : (
              <PaneTitle card={card} lines={2} className={`flex-1 ${TITLE_CLASS}`} />
            )}
          </View>
          {why === null ? (
            smartLine
          ) : (
            <Pressable
              accessibilityRole="button"
              accessibilityHint={m.circle_chat_smart_line_why_label()}
              onPress={() =>
                onWhy({ label: m.circle_chat_smart_line_why_label(), status: null, cited: why })
              }
              className="min-w-0 self-start active:opacity-70"
              testID="paneSmartLine"
            >
              {smartLine}
            </Pressable>
          )}
        </View>
        <View className="min-h-7 min-w-0 flex-row items-center gap-1">
          <PaneStatusSlot
            card={card}
            decision={decision}
            decisionJump={decisionJump}
            reason={reason}
            onWhy={onWhy}
          />
          {showHistory ? (
            <PaneStatusHistory history={history} agreement={agreement} onJump={onJump} />
          ) : null}
          {publicSource === undefined ? null : (
            <PublicLinkChip source={publicSource} entry="conversation_chip" />
          )}
          <PanePeople people={panePeople(card)} className="ml-auto" />
        </View>
      </View>
      {decision !== null && !decided ? (
        <PaneDecisionJump
          decision={decision}
          label={m.common_labels_decision()}
          onJump={decisionJump}
          className="max-w-full self-start"
        />
      ) : null}
      {settled && writable ? <PaneDecisionRun /> : null}
      {settled ? <PaneSections teamSlug={teamSlug} revealCallId={revealCallId} /> : null}
    </View>
  );
};
