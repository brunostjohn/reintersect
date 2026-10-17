import type { ChatNotificationMode } from "@reintersect/effect/schema";
import type { ReactNode } from "react";
import { m } from "@reintersect/copy/messages";
import { useZero } from "@reintersect/database/zero/react";
import { ChatNotificationModeSchema } from "@reintersect/effect/schema";
import { mutators } from "@reintersect/zero";
import { mutateOrToast } from "@/components/circles/settings/mutateOrToast";
import { useCircleChatSettings } from "@/components/circles/settings/useCircleChatSettings";
import { InsetGroup } from "@/components/native/InsetGroup";
import { GroupedCheckRow } from "@/components/settings/GroupedRows";

export interface ChatNotificationModeSectionProps {
  teamId: string;
  mode: ChatNotificationMode;
}

export const ChatNotificationModeSection = ({ teamId, mode }: ChatNotificationModeSectionProps) => {
  const z = useZero();
  const options = ChatNotificationModeSchema.literals;

  const choose = (next: ChatNotificationMode) => {
    if (next === mode) return;

    mutateOrToast(
      () => z.mutate(mutators.circleChat.setNotificationMode({ teamId, mode: next })),
      m.circle_chat_settings_notifications_failed(),
    );
  };

  return (
    <InsetGroup
      header={m.circle_chat_settings_notifications_heading()}
      footer={m.circle_chat_settings_notifications_always()}
      testID="chatNotificationModeSection"
    >
      {options.map((option, index) => (
        <GroupedCheckRow
          key={option}
          testID={`chatNotificationMode-${option}`}
          title={m.circle_chat_settings_notifications_title({ mode: option })}
          subtitle={m.circle_chat_settings_notifications_description({ mode: option })}
          selected={option === mode}
          separator={index < options.length - 1}
          onPress={() => choose(option)}
        />
      ))}
    </InsetGroup>
  );
};

export interface CircleNotificationModesProps {
  teamId: string;
  legacy: ReactNode;
}

export const CircleNotificationModes = ({ teamId, legacy }: CircleNotificationModesProps) => {
  const { state, notificationMode } = useCircleChatSettings(teamId);

  if (state === "chat" && notificationMode) {
    return <ChatNotificationModeSection teamId={teamId} mode={notificationMode} />;
  }

  return state === "pending" ? null : legacy;
};
