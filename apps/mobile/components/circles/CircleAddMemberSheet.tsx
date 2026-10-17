import type { LegendListRef } from "@legendapp/list/react-native";
import type { AddMemberCandidate } from "./useAddMemberCandidates";
import { LegendList } from "@legendapp/list/react-native";
import { m } from "@reintersect/copy/messages";
import { cn } from "@reintersect/ui-react-native";
import { Check } from "lucide-react-native";
import { useMemo, useRef, useState } from "react";
import { Pressable, View } from "react-native";
import { AvatarWrapper } from "@/components/AvatarWrapper";
import { EmptyState } from "@/components/EmptyState";
import { ListFooterSpinner } from "@/components/ListFooterSpinner";
import { Icon } from "@/components/native/Icon";
import { ListRow } from "@/components/native/ListRow";
import { NativeSheet } from "@/components/native/NativeSheet";
import { useDebouncedValue } from "@/hooks/useDebouncedValue";
import { useTheme } from "@/hooks/useTheme";
import { haptics } from "@/lib/haptics";
import { memberDisplayName } from "@/lib/people";
import { useAddMemberCandidates } from "./useAddMemberCandidates";

const SEARCH_DEBOUNCE_MS = 150;
const NO_EXCLUSIONS: ReadonlySet<string> = new Set();
const LIST_PADDING = { paddingTop: 16, paddingBottom: 40 };
const ROW_ESTIMATE = 56;

const sameSelection = (selected: ReadonlySet<string>, initial: ReadonlyArray<string>) =>
  selected.size === initial.length && initial.every((memberId) => selected.has(memberId));

export interface CircleAddMemberSheetProps {
  visible: boolean;
  title: string;
  circleSlug?: string;
  memberOfCircleSlug?: string;
  excludedMemberIds?: ReadonlySet<string>;
  initialSelection?: ReadonlyArray<string>;
  emptyMessage?: string;
  onConfirm: (memberIds: ReadonlyArray<string>) => void;
  onClose: () => void;
}

const SelectionMark = ({ selected }: { selected: boolean }) => {
  const theme = useTheme();

  return (
    <View
      className={cn(
        "size-[22px] items-center justify-center rounded-full",
        selected ? "bg-foreground" : "border-[1.5px] border-muted-foreground/40",
      )}
    >
      {selected ? <Icon icon={Check} size={14} strokeWidth={3} color={theme.background} /> : null}
    </View>
  );
};

interface CandidateRowProps {
  candidate: AddMemberCandidate;
  selected: boolean;
  last: boolean;
  onToggle: () => void;
}

const CandidateRow = ({ candidate, selected, last, onToggle }: CandidateRowProps) => {
  const name = memberDisplayName(candidate.user);

  return (
    <Pressable
      testID={`addMemberRow-${candidate.id}`}
      onPress={onToggle}
      accessibilityRole="checkbox"
      accessibilityState={{ checked: selected }}
      accessibilityLabel={m.mobile_circle_add_member_named({ name })}
    >
      {({ pressed }) => (
        <View pointerEvents="none" className={pressed ? "bg-accent" : undefined}>
          <ListRow
            title={name}
            subtitle={candidate.user?.email ?? undefined}
            leading={
              <AvatarWrapper
                memberId={candidate.id}
                user={candidate.user ?? null}
                className="size-9"
              />
            }
            leadingWidth={36}
            trailing={<SelectionMark selected={selected} />}
            separator={!last}
            size="regular"
          />
        </View>
      )}
    </Pressable>
  );
};

const AddMemberList = ({
  title,
  circleSlug,
  memberOfCircleSlug,
  excludedMemberIds = NO_EXCLUSIONS,
  initialSelection = [],
  emptyMessage = m.mobile_circles_circleaddmembersheet_everyone_in_your_workspace_is(),
  onConfirm,
  onClose,
}: Omit<CircleAddMemberSheetProps, "visible">) => {
  const [search, setSearch] = useState("");
  const [selected, setSelected] = useState<ReadonlySet<string>>(() => new Set(initialSelection));
  const debouncedSearch = useDebouncedValue(search, SEARCH_DEBOUNCE_MS);
  const listRef = useRef<LegendListRef>(null);
  const source = useAddMemberCandidates({
    circleSlug,
    memberOfCircleSlug,
    excludedMemberIds,
    search: debouncedSearch,
  });
  const { candidates } = source;
  const rowInputs = useMemo(() => ({ selected, candidates }), [selected, candidates]);

  const toggle = (memberId: string) => {
    haptics.select();
    setSelected((current) => {
      const next = new Set(current);
      if (!next.delete(memberId)) next.add(memberId);
      return next;
    });
  };

  return (
    <NativeSheet
      visible
      title={title}
      surface="grouped"
      onClose={onClose}
      cancel={{
        accessibilityLabel: m.common_actions_cancel(),
        label: m.common_actions_cancel(),
        onPress: onClose,
      }}
      confirm={{
        accessibilityLabel: m.common_actions_add(),
        disabled: sameSelection(selected, initialSelection),
        label: m.common_actions_add(),
        onPress: () => onConfirm([...selected]),
        testID: "addMembersConfirm",
      }}
      search={{
        placeholder: m.mobile_circles_circleaddmembersheet_search_people(),
        onChangeText: (text) => {
          setSearch(text);
          void listRef.current?.scrollToOffset({ animated: false, offset: 0 });
        },
      }}
    >
      <LegendList
        ref={listRef}
        data={candidates}
        extraData={rowInputs}
        keyExtractor={(candidate) => candidate.id}
        estimatedItemSize={ROW_ESTIMATE}
        recycleItems
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        contentInsetAdjustmentBehavior="automatic"
        contentContainerStyle={LIST_PADDING}
        onEndReached={source.requestMore}
        ListFooterComponent={source.growing ? <ListFooterSpinner /> : null}
        ListEmptyComponent={
          source.settled ? (
            <EmptyState
              size="compact"
              message={
                search.trim().length > 0
                  ? m.mobile_circles_circleaddmembersheet_no_one_matches_your_search()
                  : emptyMessage
              }
            />
          ) : null
        }
        renderItem={({ item, index }) => (
          <CandidateRow
            candidate={item}
            selected={selected.has(item.id)}
            last={index === candidates.length - 1}
            onToggle={() => toggle(item.id)}
          />
        )}
      />
    </NativeSheet>
  );
};

export const CircleAddMemberSheet = ({ visible, ...props }: CircleAddMemberSheetProps) =>
  visible ? <AddMemberList {...props} /> : null;
