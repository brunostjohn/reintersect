import type { CircleStatusSource } from "@/components/circles/settings/statusSet";
import { createId } from "@paralleldrive/cuid2";
import { m } from "@reintersect/copy/messages";
import { useQuery, useZero } from "@reintersect/database/zero/react";
import { Text } from "@reintersect/ui-react-native";
import { mutators, queries } from "@reintersect/zero";
import { CircleAlert } from "lucide-react-native";
import { Fragment } from "react";
import { View } from "react-native";
import Animated, { FadeIn, FadeOut } from "react-native-reanimated";
import { phaseLabel } from "@/components/chat/rows/statusChipLabel";
import { CircleStatusesSkeleton } from "@/components/circles/settings/CircleStatusesSkeleton";
import { mutateOrToast } from "@/components/circles/settings/mutateOrToast";
import { useStatusIconPicker } from "@/components/circles/settings/StatusIconPickerSheet";
import { StatusPhaseGroup } from "@/components/circles/settings/StatusPhaseGroup";
import { StatusProposalCard } from "@/components/circles/settings/StatusProposalCard";
import { activeLabels, circleStatusSet } from "@/components/circles/settings/statusSet";
import { Icon } from "@/components/native/Icon";
import { confirmDestructive } from "@/lib/confirm";

const MOTION_MS = 180;

export interface CircleStatusesPanelProps {
  teamId: string;
  canManage: boolean;
  canEdit: boolean;
}

export const CircleStatusesPanel = ({ teamId, canManage, canEdit }: CircleStatusesPanelProps) => {
  const z = useZero();
  const picker = useStatusIconPicker();
  const [rows, details] = useQuery(queries.circleChat.statuses({ teamId }));
  const statusSet = circleStatusSet(rows);
  const takenLabels = activeLabels(statusSet);

  const confirmRemove = (status: CircleStatusSource) =>
    confirmDestructive({
      title: m.circle_chat_settings_remove_title({ label: status.label }),
      message: m.circle_chat_settings_remove_description({ phase: phaseLabel(status.phase) }),
      confirmLabel: m.circle_chat_settings_remove_action(),
      onConfirm: () =>
        mutateOrToast(
          () => z.mutate(mutators.circleChat.removeStatus({ teamId, statusId: status.id })),
          m.circle_chat_settings_status_remove_failed(),
        ),
    });

  if (details.type === "error" && rows.length === 0) {
    return (
      <View
        accessibilityRole="alert"
        className="mx-4 mt-6 flex-row items-center gap-3 rounded-xl border border-border px-4 py-4"
      >
        <Icon icon={CircleAlert} size={16} tone="destructive" />
        <Text className="min-w-0 flex-1 text-[13px] text-muted-foreground">
          {m.circle_chat_settings_statuses_load_failed()}
        </Text>
      </View>
    );
  }
  if (details.type === "unknown" && rows.length === 0) return <CircleStatusesSkeleton />;

  return (
    <>
      {statusSet.proposals.length > 0 ? (
        <View className="mx-4 mt-6" testID="statusProposals">
          <Text
            accessibilityRole="header"
            className="mb-2 font-medium text-muted-foreground text-sm"
          >
            {m.circle_chat_settings_statuses_proposals_heading()}
          </Text>
          <View className="gap-2">
            {statusSet.proposals.map((proposal) => (
              <Animated.View
                key={proposal.id}
                entering={FadeIn.duration(MOTION_MS)}
                exiting={FadeOut.duration(MOTION_MS)}
              >
                <StatusProposalCard
                  proposal={proposal}
                  teamId={teamId}
                  canReview={canManage}
                  onPickIcon={picker.pick}
                  onAccept={(icon) =>
                    mutateOrToast(
                      () =>
                        z.mutate(
                          mutators.circleChat.reviewStatusProposal({
                            teamId,
                            statusId: proposal.id,
                            accept: true,
                            icon,
                          }),
                        ),
                      m.circle_chat_settings_proposal_accept_failed(),
                    )
                  }
                  onDismiss={() =>
                    mutateOrToast(
                      () =>
                        z.mutate(
                          mutators.circleChat.reviewStatusProposal({
                            teamId,
                            statusId: proposal.id,
                            accept: false,
                          }),
                        ),
                      m.circle_chat_settings_proposal_dismiss_failed(),
                    )
                  }
                />
              </Animated.View>
            ))}
          </View>
        </View>
      ) : null}

      <View className="mx-4 mt-6 overflow-hidden rounded-xl border border-border">
        {statusSet.groups.map((group, index) => (
          <Fragment key={group.phase}>
            {index > 0 ? <View className="h-px bg-border" /> : null}
            <StatusPhaseGroup
              phase={group.phase}
              statuses={group.statuses}
              canRemove={canEdit}
              canCreate={canEdit}
              takenLabels={takenLabels}
              onPickIcon={picker.pick}
              onRename={(status, label) =>
                mutateOrToast(
                  () =>
                    z.mutate(
                      mutators.circleChat.renameStatus({ teamId, statusId: status.id, label }),
                    ),
                  m.circle_chat_settings_status_update_failed(),
                )
              }
              onIcon={(status, icon) =>
                mutateOrToast(
                  () =>
                    z.mutate(
                      mutators.circleChat.renameStatus({
                        teamId,
                        statusId: status.id,
                        label: status.label,
                        icon,
                      }),
                    ),
                  m.circle_chat_settings_status_update_failed(),
                )
              }
              onRemove={confirmRemove}
              onCreate={(status) =>
                mutateOrToast(
                  () =>
                    z.mutate(
                      mutators.circleChat.createStatus({ teamId, id: createId(), ...status }),
                    ),
                  m.circle_chat_settings_status_create_failed(),
                )
              }
            />
          </Fragment>
        ))}
      </View>
      {statusSet.customCount === 0 && statusSet.proposals.length === 0 ? (
        <Text className="mx-4 mt-3 text-[13px] text-muted-foreground leading-[18px]">
          {canEdit
            ? m.circle_chat_settings_statuses_empty_can_add()
            : m.circle_chat_settings_statuses_empty()}
        </Text>
      ) : null}
      {picker.sheet}
    </>
  );
};
