import type { LayoutChangeEvent } from "react-native";
import type { NativeDropdownItem } from "@/components/menus/NativeDropdown";
import type { DecisionRecord } from "@/components/posts/DecisionContent";
import type { Post } from "@/components/posts/postContext";
import { m } from "@reintersect/copy/messages";
import { cn } from "@reintersect/ui-react-native";
import { Ellipsis } from "lucide-react-native";
import { View } from "react-native";
import { NativeDropdown } from "@/components/menus/NativeDropdown";
import { Icon } from "@/components/native/Icon";
import { DecisionContent } from "@/components/posts/DecisionContent";
import { DecisionRunFailure, DecisionRunStatus } from "@/components/posts/DecisionRunStages";
import { usePostDecision } from "@/components/posts/PostDecisionProvider";
import { usePost } from "@/components/posts/postContext";
import {
  useDecisionAnnouncements,
  useDecisionViewed,
} from "@/components/posts/useDecisionPanelEffects";

type DecisionRun = NonNullable<Post["latestDecisionRun"]>;

const CARD_CLASS = "rounded-xl border bg-card";

const DecisionMenu = () => {
  const decisions = usePostDecision();
  const items: NativeDropdownItem[] = [
    ...(decisions.running
      ? []
      : [
          {
            label: m.circles_post_actions_update_decision(),
            icon: "refresh-cw" as const,
            onPress: () => decisions.open("update"),
          },
        ]),
    {
      label: m.circles_remove_decision_action(),
      icon: "trash",
      destructive: true,
      onPress: decisions.remove,
    },
  ];

  return (
    <NativeDropdown items={items}>
      <View
        testID="decisionActionsButton"
        accessibilityRole="button"
        accessibilityLabel={m.circles_decision_actions_label()}
        className="-my-3.5 -mr-3 size-11 items-center justify-center"
      >
        <Icon icon={Ellipsis} size={16} tone="secondary" />
      </View>
    </NativeDropdown>
  );
};

interface DockedStatusProps {
  run: DecisionRun;
}

const DockedStatus = ({ run }: DockedStatusProps) => {
  const decisions = usePostDecision();

  if (decisions.updating) {
    return (
      <View className={cn(CARD_CLASS, "rounded-b-none border-brand-500/25")}>
        <DecisionRunStatus run={run} docked />
      </View>
    );
  }
  if (!decisions.updateFailed) return null;

  return (
    <View className={cn(CARD_CLASS, "rounded-b-none border-border")}>
      <DecisionRunFailure
        run={run}
        docked
        insufficient={decisions.insufficient}
        onRetry={decisions.canManage ? () => decisions.open("retry") : undefined}
      />
    </View>
  );
};

interface PublishedDecisionProps {
  decision: DecisionRecord;
  run: DecisionRun | null;
  highlighted: boolean;
}

const PublishedDecision = ({ decision, run, highlighted }: PublishedDecisionProps) => {
  const decisions = usePostDecision();
  const docked = run !== null && (decisions.updating || decisions.updateFailed);

  return (
    <View>
      {docked ? <DockedStatus run={run} /> : null}
      <View
        testID="decisionBlock"
        className={cn(
          CARD_CLASS,
          "px-4 pt-3.5 pb-1",
          docked ? "rounded-t-none border-t-0" : "",
          highlighted ? "border-foreground/25" : "border-border",
          decisions.updating && "opacity-80",
        )}
      >
        <DecisionContent
          decision={decision}
          actions={decisions.canManage ? <DecisionMenu /> : null}
        />
      </View>
    </View>
  );
};

export interface DecisionPanelProps {
  highlighted?: boolean;
  onLayout?: (event: LayoutChangeEvent) => void;
}

export const DecisionPanel = ({ highlighted = false, onLayout }: DecisionPanelProps) => {
  const { post } = usePost();
  const decisions = usePostDecision();
  const decision = post.currentDecision ?? null;
  const run = post.latestDecisionRun ?? null;
  useDecisionViewed({ decision, teamId: post.teamId });
  useDecisionAnnouncements({
    phase: decisions.phase,
    decision,
    insufficient: decisions.insufficient,
  });

  if (decisions.phase === "hidden") return null;

  return (
    <View testID="decisionPanel" onLayout={onLayout} className="mx-4">
      {decision ? (
        <PublishedDecision decision={decision} run={run} highlighted={highlighted} />
      ) : null}
      {!decision && run && decisions.phase === "running" ? (
        <View className={cn(CARD_CLASS, "border-brand-500/25")}>
          <DecisionRunStatus
            run={run}
            docked={false}
            onCancel={decisions.canManage ? decisions.cancelRun : undefined}
          />
        </View>
      ) : null}
      {!decision && run && decisions.phase === "failed" ? (
        <View className={cn(CARD_CLASS, "border-border")}>
          <DecisionRunFailure
            run={run}
            docked={false}
            insufficient={decisions.insufficient}
            onRetry={decisions.canManage ? () => decisions.open("retry") : undefined}
          />
        </View>
      ) : null}
    </View>
  );
};
