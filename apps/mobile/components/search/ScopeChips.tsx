import type { SearchScope } from "@/lib/meilisearch/types";
import { m } from "@reintersect/copy/messages";
import { View } from "react-native";
import { EdgeFadeScrollRow } from "@/components/editor/EdgeFadeScrollRow";
import { Chip } from "@/components/native/Chip";

export interface ScopeOption {
  scope: SearchScope;
  label: string;
}

interface ScopeChipsProps {
  options: readonly ScopeOption[];
  selected: SearchScope;
  onSelect: (scope: SearchScope) => void;
}

export const ScopeChips = ({ options, selected, onSelect }: ScopeChipsProps) => (
  <EdgeFadeScrollRow contentContainerClassName="px-4 pt-2 pb-1">
    <View
      accessibilityRole="radiogroup"
      accessibilityLabel={m.palette_category_label()}
      className="flex-row gap-2"
    >
      {options.map(({ scope, label }) => (
        <Chip
          key={scope}
          testID={`searchScope-${scope}`}
          label={label}
          selected={scope === selected}
          onPress={() => {
            if (scope !== selected) onSelect(scope);
          }}
        />
      ))}
    </View>
  </EdgeFadeScrollRow>
);
