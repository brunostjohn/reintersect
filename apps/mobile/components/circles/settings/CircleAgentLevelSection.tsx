import type { CircleAgentLevel } from "@reintersect/effect/schema";
import type {
  CircleAgentLevelCircle,
  CircleAgentLevelInput,
  CircleAgentLevelNote,
} from "@/components/circles/settings/circleAgentLevel";
import { m } from "@reintersect/copy/messages";
import { useQuery, useZero } from "@reintersect/database/zero/react";
import { CIRCLE_AGENT_LEVELS } from "@reintersect/effect/schema";
import { Text } from "@reintersect/ui-react-native";
import { mutators, queries } from "@reintersect/zero";
import { useRouter } from "expo-router";
import { View } from "react-native";
import {
  circleAgentLevelState,
  circleAgentLevelView,
} from "@/components/circles/settings/circleAgentLevel";
import { InsetGroup } from "@/components/native/InsetGroup";
import { Presence } from "@/components/native/Presence";
import { SegmentedControl } from "@/components/native/SegmentedControl";
import { useCircleAgentFlag } from "@/components/settings/agents/useCircleAgentFlag";
import { useMe } from "@/hooks/useMe";
import { runMutation } from "@/lib/runMutation";

const LEVEL_LABEL: Record<CircleAgentLevel, () => string> = {
  mentions: m.circle_agent_notepad_level_mentions,
  low: m.circle_agent_notepad_level_low,
  medium: m.circle_agent_notepad_level_medium,
  high: m.circle_agent_notepad_level_high,
};

const LEVEL_HINT: Record<CircleAgentLevel, () => string> = {
  mentions: m.circle_agent_notepad_level_mentions_hint,
  low: m.circle_agent_notepad_level_low_hint,
  medium: m.circle_agent_notepad_level_medium_hint,
  high: m.circle_agent_notepad_level_high_hint,
};

const NOTE_COPY: Record<CircleAgentLevelNote, () => string> = {
  externalOnly: m.circle_agent_notepad_level_external_only,
  adminsOnly: m.circle_agent_notepad_level_admins_only,
};

const LEVEL_OPTIONS = CIRCLE_AGENT_LEVELS.map((level) => ({
  value: level,
  label: LEVEL_LABEL[level](),
}));

const HINT = "text-[13px] text-muted-foreground leading-[18px]";

export interface UseCircleAgentLevelOptions {
  readonly circle: CircleAgentLevelCircle | undefined;
  readonly canManage: boolean;
  readonly roleSettled: boolean;
}

export const useCircleAgentLevel = ({
  circle,
  canManage,
  roleSettled,
}: UseCircleAgentLevelOptions) => {
  const flag = useCircleAgentFlag();
  const [pool, poolDetails] = useQuery(
    flag.enabled && circle !== undefined && queries.modelPool.status(),
  );

  return circleAgentLevelState({
    flag,
    circle,
    canManage,
    roleSettled,
    pool: { row: pool, details: poolDetails.type },
  });
};

export interface CircleAgentLevelSectionProps {
  teamId: string;
  level: CircleAgentLevelInput;
  canEdit: boolean;
  needsSubscription: boolean;
}

export const CircleAgentLevelSection = ({
  teamId,
  level,
  canEdit,
  needsSubscription,
}: CircleAgentLevelSectionProps) => {
  const z = useZero();
  const router = useRouter();
  const { isAdminOrOwner } = useMe();
  const view = circleAgentLevelView({ level, canEdit, needsSubscription });

  const choose = (next: CircleAgentLevel) => {
    if (!view.editable || next === view.current) return;
    runMutation(z.mutate(mutators.team.setCircleAgentLevel({ teamId, level: next })), {
      title: m.circle_agent_notepad_level_save_failed(),
    });
  };

  const addSubscription = () =>
    router.push(isAdminOrOwner ? "/settings/agents/workspace" : "/settings/agents");

  return (
    <InsetGroup header={m.circle_agent_notepad_level_label()} testID="circleAgentLevelSection">
      <View className="gap-2.5 px-4 py-3.5">
        <View
          pointerEvents={view.editable ? "auto" : "none"}
          accessibilityState={{ disabled: !view.editable }}
        >
          <SegmentedControl
            testID="circleAgentLevelControl"
            options={LEVEL_OPTIONS}
            selection={view.current}
            onSelect={choose}
          />
        </View>
        <View className="gap-1">
          <Text className={HINT}>{LEVEL_HINT[view.current]()}</Text>
          {view.note === null ? null : <Text className={HINT}>{NOTE_COPY[view.note]()}</Text>}
          <Presence value={view.showsGap ? true : null}>
            {() => (
              <Text testID="circleAgentSubscriptionGap" className={HINT}>
                {m.circle_agent_notepad_level_needs_subscription()}{" "}
                <Text
                  accessibilityRole="link"
                  suppressHighlighting
                  onPress={addSubscription}
                  className="font-medium text-foreground"
                >
                  {m.circle_agent_notepad_level_add_subscription()}
                </Text>
              </Text>
            )}
          </Presence>
        </View>
      </View>
    </InsetGroup>
  );
};
