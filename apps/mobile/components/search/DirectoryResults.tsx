import type { SearchResultsProps } from "@/components/search/types";
import type { HitOf } from "@/lib/meilisearch/types";
import { m } from "@reintersect/copy/messages";
import { Text } from "@reintersect/ui-react-native";
import { Array, Order } from "effect";
import { useState } from "react";
import { Pressable } from "react-native";
import { AvatarWrapper } from "@/components/AvatarWrapper";
import { SearchRow } from "@/components/search/SearchRow";
import { SearchSection } from "@/components/search/SearchSection";
import { haptics } from "@/lib/haptics";
import { highlightTokens } from "@/lib/meilisearch/highlight";

const PEOPLE_PREVIEW = 4;

type MemberHit = HitOf<"members">;

const matchesWholeName = ({ name, _matchesPosition }: MemberHit) =>
  (_matchesPosition?.name ?? []).some(({ start, length }) => start === 0 && length >= name.length);

const peopleOrder = Order.combine(
  Order.mapInput(Order.reverse(Order.boolean), matchesWholeName),
  Order.make<MemberHit>((left, right) => {
    const compared = left.name.localeCompare(right.name, undefined, {
      numeric: true,
      sensitivity: "base",
    });
    if (compared < 0) return -1;
    return compared > 0 ? 1 : 0;
  }),
);

export const CircleResults = ({ sections, open, recordSearch }: SearchResultsProps) => {
  const { circles } = sections;
  if (circles.length === 0) return null;

  return (
    <SearchSection title={m.common_labels_circles()}>
      {circles.map((hit) => (
        <SearchRow
          key={hit.id}
          testID={`searchCircleResult-${hit.slug}`}
          title={highlightTokens({ text: hit.name, matches: hit._matchesPosition?.name })}
          subtitle={hit.description || undefined}
          leading={<Text className="text-[21px]">{hit.emoji}</Text>}
          onPress={() => {
            recordSearch({ circleId: hit.id, type: "circle" });
            open.openCircle(hit.slug);
          }}
        />
      ))}
    </SearchSection>
  );
};

export const PeopleResults = ({ sections, open, recordSearch }: SearchResultsProps) => {
  const members = Array.sort(sections.members, peopleOrder);
  const signature = members.map(({ id }) => id).join();
  const [expandedFor, setExpandedFor] = useState<string | null>(null);
  if (members.length === 0) return null;

  const capped = expandedFor !== signature && members.length > PEOPLE_PREVIEW + 1;
  const shown = capped ? members.slice(0, PEOPLE_PREVIEW) : members;

  return (
    <SearchSection
      title={m.common_labels_people()}
      trailing={
        capped ? (
          <Pressable
            testID="searchPeopleShowAll"
            accessibilityRole="button"
            hitSlop={12}
            onPress={() => {
              haptics.tap();
              setExpandedFor(signature);
            }}
            className="active:opacity-50"
          >
            <Text className="text-foreground text-subhead">
              {m.mobile_search_show_all({ count: members.length })}
            </Text>
          </Pressable>
        ) : null
      }
    >
      {shown.map((hit) => (
        <SearchRow
          key={hit.id}
          title={highlightTokens({ text: hit.name, matches: hit._matchesPosition?.name })}
          subtitle={hit.subtitle || undefined}
          leading={<AvatarWrapper memberId={hit.id} className="size-7" />}
          onPress={() => {
            recordSearch({ memberId: hit.id, type: "member" });
            open.openPerson(hit.id);
          }}
        />
      ))}
    </SearchSection>
  );
};
