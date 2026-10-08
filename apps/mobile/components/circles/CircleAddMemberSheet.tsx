import type { QueryResultType } from "@reintersect/database/zero";
import { m } from "@reintersect/copy/messages";
import { useQuery } from "@reintersect/database/zero/react";
import { cn } from "@reintersect/ui-react-native";
import { queries } from "@reintersect/zero";
import { Check } from "lucide-react-native";
import { useRef, useState } from "react";
import { FlatList, Pressable, View } from "react-native";
import { AvatarWrapper } from "@/components/AvatarWrapper";
import { EmptyState } from "@/components/EmptyState";
import { Icon } from "@/components/native/Icon";
import { ListRow } from "@/components/native/ListRow";
import { NativeSheet } from "@/components/native/NativeSheet";
import { useDebouncedValue } from "@/hooks/useDebouncedValue";
import { useMe } from "@/hooks/useMe";
import { useTheme } from "@/hooks/useTheme";
import { haptics } from "@/lib/haptics";
import { compareMembers, memberDisplayName } from "@/lib/people";

const SEARCH_DEBOUNCE_MS = 150;

type Candidate = QueryResultType<typeof queries.orgs.orgMembers>[number];

const byName = compareMembers<Candidate>({
  memberId: (candidate) => candidate.id,
  myMemberId: undefined,
  user: (candidate) => candidate.user,
});

const matchesExactly = (candidate: Candidate, query: string) =>
  query !== "" &&
  (memberDisplayName(candidate.user).toLocaleLowerCase() === query ||
    candidate.user?.email?.toLocaleLowerCase() === query);

const sortCandidates = (candidates: ReadonlyArray<Candidate>, search: string) => {
  const query = search.trim().toLocaleLowerCase();
  return [...candidates].sort(
    (a, b) => Number(matchesExactly(b, query)) - Number(matchesExactly(a, query)) || byName(a, b),
  );
};

const sameSelection = (selected: ReadonlySet<string>, initial: ReadonlyArray<string>) =>
  selected.size === initial.length && initial.every((memberId) => selected.has(memberId));

export interface CircleAddMemberSheetProps {
  visible: boolean;
  title: string;
  excludedMemberIds: ReadonlySet<string>;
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
  candidate: Candidate;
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
            leading={<AvatarWrapper memberId={candidate.id} className="size-9" />}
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
  excludedMemberIds,
  initialSelection = [],
  emptyMessage = m.mobile_circles_circleaddmembersheet_everyone_in_your_workspace_is(),
  onConfirm,
  onClose,
}: Omit<CircleAddMemberSheetProps, "visible">) => {
  const { me } = useMe();
  const [search, setSearch] = useState("");
  const [selected, setSelected] = useState<ReadonlySet<string>>(() => new Set(initialSelection));
  const debouncedSearch = useDebouncedValue(search, SEARCH_DEBOUNCE_MS);
  const listRef = useRef<FlatList<Candidate>>(null);
  const [members, details] = useQuery(
    queries.orgs.orgMembers({ search: debouncedSearch.trim() || undefined }),
  );
  const candidates = sortCandidates(
    (members ?? []).filter(
      (member) => member.user && member.id !== me?.id && !excludedMemberIds.has(member.id),
    ),
    debouncedSearch,
  );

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
          listRef.current?.scrollToOffset({ animated: false, offset: 0 });
        },
      }}
    >
      <FlatList<Candidate>
        ref={listRef}
        data={candidates}
        extraData={selected}
        keyExtractor={(candidate) => candidate.id}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        contentInsetAdjustmentBehavior="automatic"
        contentContainerClassName="pt-4 pb-10"
        ListEmptyComponent={
          details.type === "complete" ? (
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
