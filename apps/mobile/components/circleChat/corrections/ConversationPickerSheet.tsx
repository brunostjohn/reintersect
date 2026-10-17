import type { ConversationTarget, PickerConversation } from "./correctionOptions";
import { LegendList } from "@legendapp/list/react-native";
import { m } from "@reintersect/copy/messages";
import { getCircleChatConversationsPageQuery } from "@reintersect/zero";
import { Search } from "lucide-react-native";
import { useState } from "react";
import { View } from "react-native";
import { conversationsSearchTerm } from "@/components/circleChat/views/conversations/conversationsFilters";
import { ListFooterSpinner } from "@/components/ListFooterSpinner";
import { GlassSheet } from "@/components/native/GlassSheet";
import { Icon } from "@/components/native/Icon";
import { SheetHeader } from "@/components/native/SheetHeader";
import { TextField } from "@/components/native/TextField";
import { useDebouncedValue } from "@/hooks/useDebouncedValue";
import { useGrowPagination } from "@/hooks/useGrowPagination";
import {
  PickerConversationRow,
  PickerEmpty,
  PickerFailed,
  PickerNewRow,
} from "./ConversationPickerRows";
import { pickerConversations } from "./correctionOptions";

const PICKER_LIMIT = 20;

const SEARCH_DEBOUNCE_MS = 150;

const PICKER_DETENTS = ["medium", "large"] as const;

const ROW_ESTIMATE = 44;

const LIST_CONTENT_STYLE = { paddingBottom: 16, paddingHorizontal: 8 } as const;

const SEARCH_FIELD = "rounded-full border-foreground/10 bg-foreground/5";

export interface ConversationPickerRequest {
  readonly key: number;
  readonly title: string;
  readonly exclude: ReadonlyArray<string>;
  readonly onPick: (target: ConversationTarget) => void;
  readonly onNew?: () => void;
}

interface PickerBodyProps {
  readonly teamId: string;
  readonly request: ConversationPickerRequest;
  readonly onDismiss: () => void;
}

const PickerBody = ({ teamId, request, onDismiss }: PickerBodyProps) => {
  const [open, setOpen] = useState(true);
  const [query, setQuery] = useState("");
  const search = useDebouncedValue(conversationsSearchTerm(query), SEARCH_DEBOUNCE_MS);
  const results = useGrowPagination({
    pageSize: PICKER_LIMIT,
    query: (limit) =>
      getCircleChatConversationsPageQuery({
        teamId,
        tab: "all",
        search,
        dir: "backward",
        limit,
        start: null,
      }),
  });
  const options = pickerConversations(results.rows ?? [], request.exclude);
  const failed = results.details.type === "error";
  const settled = results.details.type === "complete";
  const { onNew } = request;
  const close = () => setOpen(false);

  const pick = (option: PickerConversation) => {
    close();
    request.onPick({ postId: option.postId, title: option.title });
  };

  const footer = () => {
    if (failed) return <PickerFailed />;
    if (options.length > 0) return results.growing ? <ListFooterSpinner /> : null;

    return settled ? <PickerEmpty searching={search !== undefined} /> : null;
  };

  return (
    <GlassSheet
      open={open}
      onClose={close}
      onDismiss={onDismiss}
      detents={PICKER_DETENTS}
      testID="conversationPicker"
    >
      <View className="flex-1">
        <SheetHeader
          title={request.title}
          cancel={{
            label: m.common_actions_cancel(),
            onPress: close,
            testID: "conversationPickerCancel",
          }}
        />
        <View className="px-4 pt-1 pb-2">
          <TextField
            testID="conversationPickerSearch"
            value={query}
            onChangeText={setQuery}
            placeholder={m.circle_chat_machine_picker_search()}
            accessibilityLabel={m.circle_chat_machine_picker_search()}
            accessibilityRole="search"
            autoCapitalize="none"
            autoCorrect={false}
            clearButtonMode="while-editing"
            returnKeyType="search"
            containerClassName={SEARCH_FIELD}
            leading={<Icon icon={Search} size={16} tone="secondary" />}
          />
        </View>
        <LegendList
          data={options}
          keyExtractor={({ postId }) => postId}
          estimatedItemSize={ROW_ESTIMATE}
          recycleItems
          accessibilityLabel={m.circle_chat_machine_picker_label()}
          renderItem={({ item }) => <PickerConversationRow option={item} onPick={pick} />}
          ListHeaderComponent={
            onNew === undefined ? null : (
              <PickerNewRow
                onPress={() => {
                  close();
                  onNew();
                }}
              />
            )
          }
          ListFooterComponent={footer()}
          onEndReached={results.requestMore}
          onEndReachedThreshold={1}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
          contentContainerStyle={LIST_CONTENT_STYLE}
        />
      </View>
    </GlassSheet>
  );
};

export interface ConversationPickerSheetProps {
  readonly teamId: string;
  readonly request: ConversationPickerRequest | null;
  readonly onDismiss: () => void;
}

export const ConversationPickerSheet = ({
  teamId,
  request,
  onDismiss,
}: ConversationPickerSheetProps) =>
  request === null ? null : (
    <PickerBody key={request.key} teamId={teamId} request={request} onDismiss={onDismiss} />
  );
