import type { PersonRowContext } from "./PersonListRow";
import type { PersonMuteTarget } from "./PersonMuteSheet";
import type { NamedPeopleSignal } from "./types";
import { m } from "@reintersect/copy/messages";
import { Text } from "@reintersect/ui-react-native";
import { Array } from "effect";
import { Stack, useRouter } from "expo-router";
import { Sticker } from "lucide-react-native";
import { useState } from "react";
import { View } from "react-native";
import { useReducedMotion } from "react-native-reanimated";
import { AllListError } from "@/components/circlesAll/AllListError";
import { useCircleListExpanded } from "@/components/circlesAll/circleListsPreference";
import { Icon } from "@/components/native/Icon";
import { useFavouriteActions } from "@/hooks/useFavouriteActions";
import { useMe } from "@/hooks/useMe";
import { animateListChange } from "@/lib/animateListChange";
import { haptics } from "@/lib/haptics";
import { PeopleAllList } from "./PeopleAllList";
import { PeopleAllToolbar } from "./PeopleAllToolbar";
import { PeopleBulkBar } from "./PeopleBulkBar";
import { PersonMuteSheet } from "./PersonMuteSheet";
import { peopleAllItems } from "./peopleAllItems";
import { searchPeople } from "./peopleAllRows";
import { peopleAllSections } from "./personRanking";
import { useEveryoneList } from "./useEveryoneList";
import { usePersonPins } from "./usePersonPins";
import { usePersonSignals } from "./usePersonSignals";
import { useStatusCustomEmoji } from "./useStatusCustomEmoji";

const QUIET_LIST_KEY = "people-quiet";

const toggled = (selection: ReadonlyMap<string, NamedPeopleSignal>, signal: NamedPeopleSignal) => {
  const next = new Map(selection);

  if (next.has(signal.personId)) next.delete(signal.personId);
  else next.set(signal.personId, signal);

  return next;
};

export const PeopleAllScreen = () => {
  const router = useRouter();
  const reduceMotion = useReducedMotion();
  const people = usePersonSignals();
  const pins = usePersonPins(people.signals);
  const favourites = useFavouriteActions();
  const { isAdminOrOwner } = useMe();
  const [query, setQuery] = useState("");
  const [selecting, setSelecting] = useState(false);
  const [selection, setSelection] = useState<ReadonlyMap<string, NamedPeopleSignal>>(new Map());
  const [muteTarget, setMuteTarget] = useState<PersonMuteTarget | null>(null);
  const quiet = useCircleListExpanded(QUIET_LIST_KEY);
  const everyone = useEveryoneList(query);
  const customEmojiById = useStatusCustomEmoji();

  const hasPeople = people.signals.length > 0;
  const sections = peopleAllSections({
    signals: searchPeople(people.signals, query),
    now: people.now,
  });
  const items = hasPeople
    ? peopleAllItems({
        sections,
        quietExpanded: quiet.expanded,
        now: people.now,
        everyone: {
          heading: everyone.heading,
          count: everyone.count,
          failed: everyone.failed,
          empty: everyone.empty,
          slots: Array.map(everyone.rows, (member) => ({
            id: member.id,
            signal: people.signalOf(member) ?? null,
          })),
        },
      })
    : [];

  const finishSelecting = () => {
    setSelecting(false);
    setSelection(new Map());
  };

  const selectedIds = new Set(selection.keys());

  const context: PersonRowContext = {
    now: people.now,
    selecting,
    favourites,
    pins,
    customEmojiById,
    onToggleSelect: (signal) => {
      haptics.select();
      setSelection((current) => toggled(current, signal));
    },
    onCustomMute: (personId) => setMuteTarget({ personIds: [personId] }),
  };

  const toggleQuiet = () => {
    animateListChange(reduceMotion);
    quiet.setExpanded(!quiet.expanded);
  };

  const emptyState = () => {
    if (people.failed) {
      return <AllListError message={m.people_all_load_failed()} onRetry={people.retry} />;
    }
    if (people.loading) return null;

    return (
      <View testID="peopleAllEmpty" className="flex-row items-center gap-2">
        <Icon icon={Sticker} size={16} tone="secondary" />
        <Text className="shrink text-muted-foreground text-sm">
          {isAdminOrOwner ? m.people_all_empty_admin() : m.people_all_empty_member()}
        </Text>
      </View>
    );
  };

  return (
    <View className="flex-1">
      <Stack.Screen options={{ headerLargeTitle: true, title: m.common_labels_people() }} />
      <PeopleAllToolbar
        selecting={selecting}
        showSelect={hasPeople}
        showInvite={isAdminOrOwner}
        onToggleSelecting={() => (selecting ? finishSelecting() : setSelecting(true))}
        onInvite={() => router.push("/settings/invites")}
      />
      <Stack.SearchBar
        placeholder={m.people_all_search_label()}
        autoCapitalize="none"
        hideWhenScrolling
        onChangeText={(event) => setQuery(event.nativeEvent.text)}
        onCancelButtonPress={() => setQuery("")}
      />
      <PeopleAllList
        items={items}
        context={context}
        selectedIds={selectedIds}
        query={query}
        growing={everyone.growing}
        empty={emptyState()}
        onToggleQuiet={toggleQuiet}
        onEndReached={everyone.requestMore}
        onRetryEveryone={everyone.retry}
      />
      {selecting ? (
        <PeopleBulkBar
          signals={Array.fromIterable(selection.values())}
          onCustomMute={setMuteTarget}
          onDone={finishSelecting}
        />
      ) : null}
      <PersonMuteSheet target={muteTarget} onClose={() => setMuteTarget(null)} />
    </View>
  );
};
