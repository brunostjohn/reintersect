import type { TeamKind } from "@reintersect/effect/schema";
import { m } from "@reintersect/copy/messages";
import { useZero } from "@reintersect/database/zero/react";
import { mutators } from "@reintersect/zero";
import { Alert } from "react-native";
import { circleKindOptions } from "@/components/circles/settings/circleChatSettingsState";
import { mutateOrToast } from "@/components/circles/settings/mutateOrToast";
import { InsetGroup } from "@/components/native/InsetGroup";
import { GroupedCheckRow } from "@/components/settings/GroupedRows";

export interface CircleKindSectionProps {
  teamId: string;
  circleName: string;
  kind: TeamKind;
  lockedKind: TeamKind | undefined;
}

export const CircleKindSection = ({
  teamId,
  circleName,
  kind,
  lockedKind,
}: CircleKindSectionProps) => {
  const z = useZero();
  const options = circleKindOptions({ kind, lockedKind });

  const confirm = (next: TeamKind) =>
    Alert.alert(
      m.circle_chat_settings_kind_confirm_title({ kind: next, circle: circleName }),
      m.circle_chat_settings_kind_confirm_description({ kind: next }),
      [
        { style: "cancel", text: m.common_actions_cancel() },
        {
          text: m.circle_chat_settings_kind_confirm_action({ kind: next }),
          onPress: () =>
            mutateOrToast(
              () => z.mutate(mutators.team.setKind({ teamId, kind: next })),
              m.circle_chat_settings_kind_failed(),
            ),
        },
      ],
    );

  return (
    <InsetGroup header={m.circle_chat_settings_kind_heading()} testID="circleKindSection">
      {options.map((option, index) => (
        <GroupedCheckRow
          key={option.kind}
          testID={`circleKind-${option.kind}`}
          title={m.circle_chat_settings_kind_title({ kind: option.kind })}
          subtitle={
            option.lockedKind === undefined
              ? m.circle_chat_settings_kind_description({ kind: option.kind })
              : m.circle_chat_settings_kind_locked({ kind: option.lockedKind })
          }
          selected={option.selected}
          disabled={option.blocked}
          separator={index < options.length - 1}
          onPress={() => confirm(option.kind)}
        />
      ))}
    </InsetGroup>
  );
};
