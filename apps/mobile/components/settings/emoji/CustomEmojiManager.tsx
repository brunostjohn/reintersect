import type { CustomEmojiEditing } from "@/components/settings/emoji/types";
import { m } from "@reintersect/copy/messages";
import { useQuery } from "@reintersect/database/zero/react";
import { Text } from "@reintersect/ui-react-native";
import { queries } from "@reintersect/zero";
import { useState } from "react";
import { View } from "react-native";
import { CardCell } from "@/components/lists/CardCell";
import { CustomEmojiDraft } from "@/components/settings/emoji/CustomEmojiDraft";
import { CustomEmojiRow } from "@/components/settings/emoji/CustomEmojiRow";
import { customEmojiItems } from "@/components/settings/emoji/customEmojiItems";
import { customEmojiNameIssue } from "@/components/settings/emoji/customEmojiName";
import { SettingsList } from "@/components/settings/SettingsList";
import { SettingsSectionLabel } from "@/components/settings/SettingsScaffold";
import { useMyMemberId } from "@/lib/member";

interface CustomEmojiScreen {
  title: string;
  testID: string;
}

type CustomEmojiManagerProps = CustomEmojiScreen &
  (
    | { teamId: null; circleName?: never; canManage: boolean }
    | { teamId: string; circleName: string; canManage: boolean }
  );

export const CustomEmojiManager = ({
  title,
  testID,
  teamId,
  circleName,
  canManage,
}: CustomEmojiManagerProps) => {
  const myMemberId = useMyMemberId();
  const [allEmoji, details] = useQuery(queries.customEmoji.workspace({}));
  const [editing, setEditing] = useState<CustomEmojiEditing | null>(null);
  const liveEmoji = (allEmoji ?? []).filter((emoji) => emoji.deletedAt === null);
  const rows = liveEmoji.filter((emoji) => emoji.teamId === teamId);
  const audience =
    teamId === null
      ? m.settings_workspace_emoji_add_audience_workspace()
      : m.settings_workspace_emoji_add_audience_circle({ circleName });

  const nameIssue = (value: string, currentId?: string) =>
    customEmojiNameIssue({ currentId, emoji: liveEmoji, value });

  return (
    <SettingsList
      testID={testID}
      title={title}
      header={
        <>
          <CustomEmojiDraft teamId={teamId} audience={audience} nameIssue={nameIssue} />
          {details.type === "error" ? (
            <Text
              accessibilityRole="alert"
              className="mx-4 mt-6 text-[13px] text-destructive leading-[18px]"
            >
              {m.settings_workspace_emoji_load_failed()}
            </Text>
          ) : null}
        </>
      }
      items={customEmojiItems({ emoji: rows, editingId: editing?.id ?? null })}
      renderItem={(item) => {
        if (item.kind === "label") {
          return (
            <View testID="customEmojiList">
              <SettingsSectionLabel>{m.settings_workspace_emoji_list_label()}</SettingsSectionLabel>
            </View>
          );
        }

        const { emoji, edge } = item;
        const editMode = editing?.id === emoji.id ? editing.mode : null;

        return (
          <CardCell edge={edge}>
            <CustomEmojiRow
              key={editMode === null ? undefined : `${emoji.id}:${editMode}`}
              emoji={emoji}
              manageable={emoji.addedByMemberId === myMemberId || canManage}
              editMode={editMode}
              nameIssue={nameIssue}
              separator={edge === "first" || edge === "middle"}
              onEdit={(mode) => setEditing({ id: emoji.id, mode })}
              onDone={() => setEditing((current) => (current?.id === emoji.id ? null : current))}
            />
          </CardCell>
        );
      }}
    />
  );
};
