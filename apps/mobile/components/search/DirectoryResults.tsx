import type { SearchHitItem, SearchRowContext } from "@/components/search/types";
import { Text } from "@reintersect/ui-react-native";
import { AvatarWrapper } from "@/components/AvatarWrapper";
import { SearchRow } from "@/components/search/SearchRow";
import { highlightTokens } from "@/lib/meilisearch/highlight";

interface CircleResultRowProps {
  item: Extract<SearchHitItem, { kind: "circle" }>;
  context: SearchRowContext;
}

export const CircleResultRow = ({ item: { hit }, context }: CircleResultRowProps) => (
  <SearchRow
    testID={`searchCircleResult-${hit.slug}`}
    title={highlightTokens({ text: hit.name, matches: hit._matchesPosition?.name })}
    subtitle={hit.description || undefined}
    leading={<Text className="text-[21px]">{hit.emoji}</Text>}
    onPress={() => {
      context.recordSearch({ circleId: hit.id, type: "circle" });
      context.open.openCircle(hit.slug);
    }}
    onPressIn={() => context.preloadCircle(hit.id)}
  />
);

interface PersonResultRowProps {
  item: Extract<SearchHitItem, { kind: "person" }>;
  context: SearchRowContext;
}

export const PersonResultRow = ({ item: { hit }, context }: PersonResultRowProps) => (
  <SearchRow
    title={highlightTokens({ text: hit.name, matches: hit._matchesPosition?.name })}
    subtitle={hit.subtitle || undefined}
    leading={<AvatarWrapper memberId={hit.id} className="size-7" />}
    onPress={() => {
      context.recordSearch({ memberId: hit.id, type: "member" });
      context.open.openPerson(hit.id);
    }}
    onPressIn={() => context.preloadPerson(hit.id)}
  />
);
