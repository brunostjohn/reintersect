import type { Favourites } from "@/components/home/homeMenuSections";
import type { MessageSnippet, PersonRowLine } from "./peopleAllRows";
import type { NamedPeopleSignal, PersonEntry } from "./types";
import type { PersonPins } from "./usePersonPins";
import type { StatusCustomEmojiLookup } from "./useStatusCustomEmoji";
import { m } from "@reintersect/copy/messages";
import { useRouter } from "expo-router";
import { memo } from "react";
import { View } from "react-native";
import { AvatarWrapper } from "@/components/AvatarWrapper";
import { useDmChatIntent } from "@/components/circleChat/useCircleChatIntent";
import { RowMenuButton, RowTitle, SelectableRow } from "@/components/circlesAll/AllListRowParts";
import { sameEntryRowProps } from "@/components/lists/rowEquality";
import { NativeContextMenu } from "@/components/native/NativeContextMenu";
import { PersonListMarks } from "./PersonListMarks";
import { PersonStatusEmoji } from "./PersonStatusEmoji";
import { isUnread } from "./personRanking";
import { usePersonListRowMenu } from "./usePersonListRowMenu";

const AVATAR_SIZE = 20;

export interface PersonRowContext {
  readonly now: number;
  readonly selecting: boolean;
  readonly favourites: Favourites;
  readonly pins: PersonPins;
  readonly customEmojiById: StatusCustomEmojiLookup;
  readonly onToggleSelect: (signal: NamedPeopleSignal) => void;
  readonly onCustomMute: (personId: string) => void;
}

export interface PersonListRowProps {
  entry: PersonEntry;
  selected: boolean;
  context: PersonRowContext;
}

const snippetText = (snippet: MessageSnippet) => {
  if (snippet.kind === "call") return m.people_all_line_call();
  if (snippet.kind === "attachment") {
    return snippet.mine ? m.people_all_line_attachment_mine() : m.people_all_line_attachment();
  }

  return snippet.mine ? m.people_all_line_mine({ line: snippet.text }) : snippet.text;
};

const lineText = (line: PersonRowLine) => {
  if (line.kind === "waiting") {
    return line.snippet === null
      ? m.people_all_reason_waiting()
      : m.people_all_reason_waiting_line({ line: snippetText(line.snippet) });
  }
  if (line.kind === "promise") {
    return line.overdue
      ? m.people_all_reason_promise_overdue({ text: line.text })
      : m.people_all_reason_promise_due({ text: line.text });
  }
  if (line.kind === "unread") {
    return line.snippet === null
      ? m.people_all_reason_unread({ count: line.count })
      : m.people_all_reason_unread_line({ count: line.count, line: snippetText(line.snippet) });
  }
  if (line.kind === "message") return snippetText(line.snippet);
  if (line.kind === "title") return line.text;

  return undefined;
};

const PersonListRowView = ({ entry, selected, context }: PersonListRowProps) => {
  const router = useRouter();
  const preloadDm = useDmChatIntent();
  const { signal, line } = entry;
  const { personId, name } = signal;
  const { selecting } = context;
  const menuItems = usePersonListRowMenu({
    favourites: context.favourites,
    pins: context.pins,
    signal,
    onCustomMute: () => context.onCustomMute(personId),
  });

  const press = () => {
    if (selecting) {
      context.onToggleSelect(signal);
      return;
    }
    router.push(`/person/${personId}`);
  };

  return (
    <NativeContextMenu items={selecting ? [] : menuItems} title={name}>
      <SelectableRow
        testID="peopleAllRow"
        label={name}
        selectLabel={m.people_all_select_person({ name })}
        selecting={selecting}
        selected={selected}
        onPress={press}
        onPressIn={selecting ? undefined : () => preloadDm(personId)}
      >
        <View className="min-w-0 flex-1 flex-row items-center gap-3 py-2">
          <AvatarWrapper
            memberId={personId}
            user={signal.person.user}
            presence
            size={AVATAR_SIZE}
            className="size-5"
          />
          <RowTitle
            name={name}
            reason={lineText(line)}
            strong={
              !signal.muted &&
              (isUnread(signal) || signal.waitingOnYou || signal.duePromise !== null)
            }
            muted={signal.muted}
            accessory={
              <PersonStatusEmoji personId={personId} customEmojiById={context.customEmojiById} />
            }
          />
          <PersonListMarks signal={signal} now={context.now} />
        </View>
        {selecting ? null : (
          <RowMenuButton
            items={menuItems}
            title={name}
            accessibilityLabel={m.common_a11y_actions_for({ name })}
          />
        )}
      </SelectableRow>
    </NativeContextMenu>
  );
};

export const PersonListRow = memo(PersonListRowView, sameEntryRowProps);
