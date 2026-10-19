import type { QueryResultDetails, QueryResultType } from "@reintersect/database/zero";
import { m } from "@reintersect/copy/messages";
import { useQuery } from "@reintersect/database/zero/react";
import { Text } from "@reintersect/ui-react-native";
import { queries } from "@reintersect/zero";
import { History } from "lucide-react-native";
import { useEffect, useRef } from "react";
import { ActivityIndicator, Pressable, ScrollView, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Icon } from "@/components/native/Icon";
import { NativeSheet } from "@/components/native/NativeSheet";
import { DecisionContent, DecisionFooter } from "@/components/posts/DecisionContent";
import { captureMobileEvent } from "@/lib/analytics";
import { useMyMemberId } from "@/lib/member";

interface DecisionRevisionSheetProps {
  decisionId: string;
  postId: string;
  teamId: string;
  onClose: () => void;
  onSelect: (decisionId: string) => void;
}

type Decision = NonNullable<QueryResultType<typeof queries.decisions.byId>>;

interface DecisionRevisionContentProps {
  decision: Decision | undefined;
  state: QueryResultDetails["type"];
  removed: boolean;
  superseded: boolean;
}

const DecisionRevisionContent = ({
  decision,
  state,
  removed,
  superseded,
}: DecisionRevisionContentProps) => {
  if (state === "error") {
    return (
      <View className="gap-2 pt-3 pb-6" accessibilityRole="alert">
        <Text className="font-semibold text-base text-foreground">
          {m.circles_decision_viewer_load_failed()}
        </Text>
        <Text className="text-muted-foreground text-sm leading-[23px]">
          {m.circles_decision_viewer_load_failed_description()}
        </Text>
      </View>
    );
  }

  if (decision) {
    return (
      <>
        {removed ? (
          <View className="mb-5 gap-1">
            <Text className="font-medium text-foreground text-sm">
              {m.circles_decision_viewer_removed()}
            </Text>
            <Text className="text-muted-foreground text-sm">
              {m.circles_decision_viewer_removed_description()}
            </Text>
          </View>
        ) : null}
        <DecisionContent decision={decision} superseded={superseded} footer={false} />
      </>
    );
  }

  if (state === "complete") {
    return (
      <View className="gap-2 pt-3 pb-6">
        <Text className="font-semibold text-base text-foreground">
          {m.circles_decision_viewer_unavailable()}
        </Text>
        <Text className="text-muted-foreground text-sm leading-[23px]">
          {m.circles_decision_viewer_unavailable_description()}
        </Text>
      </View>
    );
  }

  return (
    <View
      className="items-center gap-3 py-12"
      accessibilityRole="progressbar"
      accessibilityLabel={m.circles_decision_viewer_loading()}
    >
      <ActivityIndicator />
    </View>
  );
};

interface SupersededBannerProps {
  currentDecisionId: string | null;
  supersededAt: number | undefined;
  onSelect: (decisionId: string) => void;
}

const supersededText = (supersededAt: number | undefined) =>
  supersededAt === undefined
    ? m.common_labels_superseded()
    : `${m.common_labels_superseded()} ${new Date(supersededAt).toLocaleDateString(undefined, {
        day: "numeric",
        month: "short",
      })}`;

const SupersededBanner = ({ currentDecisionId, supersededAt, onSelect }: SupersededBannerProps) => {
  if (currentDecisionId === null) {
    return (
      <View className="flex-row items-center gap-2.5 border-border border-y bg-muted/40 px-[22px] py-[11px]">
        <Icon icon={History} size={14} tone="secondary" />
        <Text className="min-w-0 flex-1 text-[13px] text-muted-foreground">
          {`${supersededText(supersededAt)} ${m.circles_decision_viewer_no_active()}`}
        </Text>
      </View>
    );
  }

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={m.circles_decision_viewer_view_current_label()}
      onPress={() => onSelect(currentDecisionId)}
      className="min-h-11 flex-row items-center gap-2.5 border-border border-y bg-muted/40 px-[22px] py-[11px] active:bg-muted/60"
    >
      <Icon icon={History} size={14} tone="secondary" />
      <Text className="min-w-0 flex-1 text-[13px] text-foreground/80">
        {`${supersededText(supersededAt)} ${m.circles_decision_viewer_by_newer()}`}
      </Text>
      <Text className="shrink-0 font-medium text-[13px] text-brand-600 dark:text-brand-400">
        {m.circles_decision_viewer_view_current()}
      </Text>
    </Pressable>
  );
};

export const DecisionRevisionSheet = ({
  decisionId,
  postId,
  teamId,
  onClose,
  onSelect,
}: DecisionRevisionSheetProps) => {
  const myMemberId = useMyMemberId();
  const insets = useSafeAreaInsets();
  const viewed = useRef(new Set<string>());
  const [decision, details] = useQuery(queries.decisions.byId({ decisionId, postId }));
  const currentDecisionId = decision?.post?.currentDecisionId ?? null;
  const [successor, successorDetails] = useQuery(
    decision && decision.id !== currentDecisionId
      ? queries.decisions.nextForPost({
          postId,
          createdAfter: decision.createdAt,
        })
      : undefined,
  );
  const superseded =
    !!decision && decision.id !== currentDecisionId && (currentDecisionId !== null || !!successor);
  const removed =
    !!decision &&
    decision.id !== currentDecisionId &&
    currentDecisionId === null &&
    successorDetails.type === "complete" &&
    !successor;

  useEffect(() => {
    if (!decision || viewed.current.has(decision.id)) return;
    viewed.current.add(decision.id);
    captureMobileEvent("decision_viewed", {
      decision_id: decision.id,
      post_id: postId,
      target_circle_id: teamId,
      is_resolver: decision.resolvedById === myMemberId,
      is_participant: decision.participants.some(
        (participant) => participant.memberId === myMemberId,
      ),
      decision_surface: "timeline",
    });
  }, [decision, myMemberId, postId, teamId]);

  return (
    <NativeSheet
      visible
      title={m.common_labels_decision()}
      onClose={onClose}
      cancel={{ label: m.common_actions_close(), icon: "x", onPress: onClose }}
    >
      <ScrollView
        className="flex-1"
        contentInsetAdjustmentBehavior="automatic"
        contentContainerClassName="pb-6"
      >
        {superseded ? (
          <SupersededBanner
            currentDecisionId={currentDecisionId}
            supersededAt={successor?.createdAt}
            onSelect={onSelect}
          />
        ) : null}
        <View className={superseded ? "px-[22px] pt-5" : "px-[22px] pt-2"}>
          <DecisionRevisionContent
            decision={decision}
            state={details.type}
            removed={removed}
            superseded={superseded}
          />
        </View>
      </ScrollView>
      {decision && details.type !== "error" ? (
        <View className="px-[22px]" style={{ paddingBottom: insets.bottom }}>
          <DecisionFooter decision={decision} className="mt-0" />
        </View>
      ) : null}
    </NativeSheet>
  );
};
