import type { CustomEmojiEditing } from "@/components/settings/emoji/types";
import { m } from "@reintersect/copy/messages";
import { useQuery } from "@reintersect/database/zero/react";
import { Text } from "@reintersect/ui-react-native";
import { queries } from "@reintersect/zero";
import { useState } from "react";
import { InsetGroup } from "@/components/native/InsetGroup";
import { CustomEmojiDraft } from "@/components/settings/emoji/CustomEmojiDraft";
import { CustomEmojiRow } from "@/components/settings/emoji/CustomEmojiRow";
import { customEmojiNameIssue } from "@/components/settings/emoji/customEmojiName";
import { useMyMemberId } from "@/lib/member";

type CustomEmojiManagerProps =
  | { teamId: null; circleName?: never; canManage: boolean }
  | { teamId: string; circleName: string; canManage: boolean };

export const CustomEmojiManager = ({ teamId, circleName, canManage }: CustomEmojiManagerProps) => {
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
      {rows.length > 0 ? (
        <InsetGroup header={m.settings_workspace_emoji_list_label()} testID="customEmojiList">
          {rows.map((emoji, index) => (
            <CustomEmojiRow
              key={emoji.id}
              emoji={emoji}
              manageable={emoji.addedByMemberId === myMemberId || canManage}
              editMode={editing?.id === emoji.id ? editing.mode : null}
              nameIssue={nameIssue}
              separator={index < rows.length - 1}
              onEdit={(mode) => setEditing({ id: emoji.id, mode })}
              onDone={() => setEditing((current) => (current?.id === emoji.id ? null : current))}
            />
          ))}
        </InsetGroup>
      ) : null}
    </>
  );
};
