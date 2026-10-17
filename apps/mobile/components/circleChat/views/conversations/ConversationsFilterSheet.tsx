import type { ReactNode } from "react";
import type { CircleStatusOption } from "@/components/chat/model/cardTypes";
import type { ConversationsFilters } from "./conversationsFilters";
import { m } from "@reintersect/copy/messages";
import { Text } from "@reintersect/ui-react-native";
import { Array, Option } from "effect";
import { useState } from "react";
import { Pressable, ScrollView, View } from "react-native";
import { AvatarWrapper } from "@/components/AvatarWrapper";
import { phaseLabel } from "@/components/chat/rows/statusChipLabel";
import { StatusGlyph } from "@/components/circleChat/views/shared/ViewGlyphs";
import { ViewPill } from "@/components/circleChat/views/shared/ViewPill";
import { GlassSheet } from "@/components/native/GlassSheet";
import { SheetHeader } from "@/components/native/SheetHeader";
import { TextField } from "@/components/native/TextField";
import { conversationsFilterCount, statusFilterGroups } from "./conversationsFilters";
import { useConversationPeopleSearch } from "./useConversationPeopleSearch";

interface FilterGroupProps {
  label: string;
  children: ReactNode;
}

const FilterGroup = ({ label, children }: FilterGroupProps) => (
  <View accessibilityRole="radiogroup" accessibilityLabel={label} className="min-w-0 gap-2">
    <Text className="font-medium text-muted-foreground text-xs leading-4">{label}</Text>
    {children}
  </View>
);

interface FilterBodyProps {
  filters: ConversationsFilters;
  statuses: ReadonlyArray<CircleStatusOption>;
  onChange: (filters: ConversationsFilters) => void;
}

interface StatusChoice {
  readonly key: string;
  readonly value: string;
  readonly label: string;
  readonly phase: CircleStatusOption["phase"] | null;
}

const statusChoices = (statuses: ReadonlyArray<CircleStatusOption>) =>
  Array.flatMap(
    statusFilterGroups(statuses),
    (group): ReadonlyArray<StatusChoice> => [
      { key: group.phase, value: group.phase, label: phaseLabel(group.phase), phase: group.phase },
      ...Array.filterMap(group.statuses, ({ id, label }) =>
        id === null || label === null
          ? Option.none()
          : Option.some({ key: id, value: id, label, phase: null }),
      ),
    ],
  );

const StatusChips = ({ filters, statuses, onChange }: FilterBodyProps) => (
  <FilterGroup label={m.circle_chat_views_conversations_status_filter()}>
    <View className="flex-row flex-wrap gap-1.5">
      <ViewPill
        variant="chip"
        label={m.circle_chat_views_conversations_status_any()}
        selected={filters.status === null}
        onPress={() => onChange({ ...filters, status: null })}
      />
      {statusChoices(statuses).map((choice) => (
        <ViewPill
          key={choice.key}
          variant="chip"
          label={choice.label}
          selected={filters.status === choice.value}
          leading={choice.phase === null ? undefined : <StatusGlyph phase={choice.phase} />}
          onPress={() => onChange({ ...filters, status: choice.value })}
        />
      ))}
    </View>
  </FilterGroup>
);

const PersonChips = ({ filters, onChange }: Omit<FilterBodyProps, "statuses">) => {
  const [query, setQuery] = useState("");
  const people = useConversationPeopleSearch({ query, selectedId: filters.person });

  return (
    <FilterGroup label={m.circle_chat_views_conversations_person_filter()}>
      <TextField
        value={query}
        onChangeText={setQuery}
        autoCapitalize="none"
        autoCorrect={false}
        placeholder={m.circle_chat_views_conversations_person_search()}
        accessibilityLabel={m.circle_chat_views_conversations_person_search()}
        testID="conversationsPersonSearch"
      />
      <View className="flex-row flex-wrap gap-1.5">
        {people.searching ? null : (
          <ViewPill
            variant="chip"
            label={m.circle_chat_views_conversations_person_any()}
            selected={filters.person === null}
            onPress={() => onChange({ ...filters, person: null })}
          />
        )}
        {people.shown.map((person) => (
          <ViewPill
            key={person.memberId}
            variant="chip"
            label={person.name}
            selected={filters.person === person.memberId}
            leading={
              <AvatarWrapper memberId={person.memberId} user={person.user} className="size-4" />
            }
            onPress={() => onChange({ ...filters, person: person.memberId })}
          />
        ))}
        {people.noMatches ? (
          <Text className="py-1.5 text-[13px] text-muted-foreground">
            {m.common_feedback_no_matches_for({ query: query.trim() })}
          </Text>
        ) : null}
      </View>
    </FilterGroup>
  );
};

export interface ConversationsFilterSheetProps extends FilterBodyProps {
  open: boolean;
  onClose: () => void;
}

export const ConversationsFilterSheet = ({
  open,
  onClose,
  filters,
  statuses,
  onChange,
}: ConversationsFilterSheetProps) => {
  const [session, setSession] = useState(0);
  const [wasOpen, setWasOpen] = useState(open);
  const count = conversationsFilterCount(filters);

  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) setSession(session + 1);
  }

  return (
    <GlassSheet open={open} onClose={onClose} testID="conversationsFilterSheet">
      <SheetHeader
        title={m.circle_chat_views_conversations_filters()}
        confirm={{
          label: m.common_actions_done(),
          onPress: onClose,
          variant: "plain",
          testID: "conversationsFilterDone",
        }}
      />
      <View className="h-6 flex-row justify-end px-4">
        {count > 0 ? (
          <Pressable
            accessibilityRole="button"
            hitSlop={8}
            onPress={() => onChange({ ...filters, status: null, person: null })}
            className="active:opacity-60"
            testID="conversationsFilterClear"
          >
            <Text className="font-medium text-[13px] text-muted-foreground leading-6">
              {m.circle_chat_views_conversations_clear_filters()}
            </Text>
          </Pressable>
        ) : null}
      </View>
      <ScrollView
        key={session}
        keyboardShouldPersistTaps="handled"
        contentContainerClassName="gap-5 px-4 pt-1 pb-6"
      >
        <StatusChips filters={filters} statuses={statuses} onChange={onChange} />
        <PersonChips filters={filters} onChange={onChange} />
      </ScrollView>
    </GlassSheet>
  );
};
