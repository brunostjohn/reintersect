import type { SelectOption } from "@reintersect/tiptap/isomorphic/blockUi";
import type {
  IntegrationBlockSearchOption,
  OptionSearchState,
  SearchOutcome,
} from "@reintersect/tiptap/isomorphic/blockUiView";
import type { SelectControlProps } from "./types";
import { LegendList } from "@legendapp/list/react-native";
import { m } from "@reintersect/copy/messages";
import { cn, Text } from "@reintersect/ui-react-native";
import { Check, ChevronsUpDown } from "lucide-react-native";
import { useState } from "react";
import { ActivityIndicator, Pressable, View } from "react-native";
import { Icon } from "@/components/native/Icon";
import { ListRow } from "@/components/native/ListRow";
import { NativeSheet } from "@/components/native/NativeSheet";
import { useTheme } from "@/hooks/useTheme";
import { haptics } from "@/lib/haptics";
import { ControlBox } from "./Field";
import { useOptionSearch } from "./useOptionSearch";

type Search = (query: string) => Promise<SearchOutcome>;

interface SearchStatusProps {
  readonly state: OptionSearchState;
  readonly hasSuggestions: boolean;
  readonly onRetry: () => void;
}

const STATUS_TEXT = "min-w-0 shrink text-[13px] text-muted-foreground leading-[18px]";

const OPTION_ROW_ESTIMATE = 56;

const SHEET_PADDING = { paddingTop: 8, paddingBottom: 40 };

const optionKey = (option: IntegrationBlockSearchOption) => option.value;

const SearchStatus = ({ state, hasSuggestions, onRetry }: SearchStatusProps) => {
  const theme = useTheme();

  if (state.status === "searching") {
    return (
      <View accessibilityLiveRegion="polite" className="flex-row items-center gap-2 px-4 py-3">
        <ActivityIndicator size="small" color={theme.mutedForeground} />
        <Text className={STATUS_TEXT}>{m.integration_blocks_interactive_select_searching()}</Text>
      </View>
    );
  }
  if (state.status === "failed") {
    return (
      <View
        accessibilityLiveRegion="polite"
        className="flex-row flex-wrap items-center gap-x-3 gap-y-1 px-4 py-3"
      >
        <Text className={cn(STATUS_TEXT, "text-destructive")}>
          {m.integration_blocks_interactive_search_failed()}
        </Text>
        <Pressable
          testID="searchRetry"
          accessibilityRole="button"
          hitSlop={8}
          onPress={onRetry}
          className="min-h-9 justify-center rounded-md px-2 active:bg-foreground/[0.06]"
        >
          <Text className="font-medium text-[13px] text-foreground leading-[18px]">
            {m.common_actions_try_again()}
          </Text>
        </Pressable>
      </View>
    );
  }
  if (state.status === "completed" && state.options.length === 0) {
    return (
      <Text accessibilityLiveRegion="polite" className={cn(STATUS_TEXT, "px-4 py-3")}>
        {m.common_feedback_no_matches_for({ query: state.query })}
      </Text>
    );
  }
  if (state.status === "idle" && !hasSuggestions) {
    return (
      <Text className={cn(STATUS_TEXT, "px-4 py-3")}>
        {m.integration_blocks_interactive_select_search_hint()}
      </Text>
    );
  }

  return null;
};

interface SearchSheetProps {
  readonly title: string;
  readonly value: string | null;
  readonly suggestions: ReadonlyArray<SelectOption>;
  readonly search: Search;
  readonly onClose: () => void;
  readonly onChoose: (option: IntegrationBlockSearchOption) => void;
}

const SearchSheet = ({
  title,
  value,
  suggestions,
  search,
  onClose,
  onChoose,
}: SearchSheetProps) => {
  const { state, update, retry } = useOptionSearch(search);
  const shown: ReadonlyArray<IntegrationBlockSearchOption> =
    state.status === "idle" ? suggestions : state.options;

  return (
    <NativeSheet
      visible
      title={title}
      onClose={onClose}
      cancel={{ label: m.common_actions_close(), onPress: onClose }}
      search={{ placeholder: m.common_actions_search(), onChangeText: update }}
    >
      <LegendList
        data={shown}
        extraData={value}
        keyExtractor={optionKey}
        estimatedItemSize={OPTION_ROW_ESTIMATE}
        recycleItems
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        contentInsetAdjustmentBehavior="automatic"
        contentContainerStyle={SHEET_PADDING}
        renderItem={({ item }) => (
          <ListRow
            testID={`searchOption-${item.value}`}
            title={item.label}
            subtitle={item.description}
            titleLines={1}
            subtitleLines={1}
            trailing={
              item.value === value ? <Icon icon={Check} size={16} tone="label" /> : undefined
            }
            onPress={() => {
              haptics.select();
              onChoose(item);
            }}
          />
        )}
        ListFooterComponent={
          <SearchStatus state={state} hasSuggestions={suggestions.length > 0} onRetry={retry} />
        }
      />
    </NativeSheet>
  );
};

export interface SearchSelectProps extends SelectControlProps {
  readonly suggestions: ReadonlyArray<SelectOption>;
  readonly search: Search;
  readonly onChange: (option: IntegrationBlockSearchOption) => void;
}

export const SearchSelect = ({
  suggestions,
  search,
  onChange,
  value,
  ...control
}: SearchSelectProps) => {
  const [open, setOpen] = useState(false);

  return (
    <>
      <ControlBox
        {...control}
        expanded={open}
        trailing={<Icon icon={ChevronsUpDown} size={14} tone="secondary" />}
        onPress={() => {
          haptics.tap();
          setOpen(true);
        }}
      />
      {open ? (
        <SearchSheet
          title={control.label}
          value={value}
          suggestions={suggestions}
          search={search}
          onClose={() => setOpen(false)}
          onChoose={(option) => {
            setOpen(false);
            onChange(option);
          }}
        />
      ) : null}
    </>
  );
};
