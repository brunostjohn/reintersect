import { m } from "@reintersect/copy/messages";
import { Stack } from "expo-router";
import { haptics } from "@/lib/haptics";
import { NATIVE_ICONS } from "@/lib/nativeIcons.generated";

type CirclesFilter = "all" | "external";

const FILTERS: ReadonlyArray<CirclesFilter> = ["all", "external"];

const FILTER_LABELS: Record<CirclesFilter, () => string> = {
  all: m.common_labels_all,
  external: m.connect_sidebar_section_external,
};

export interface CirclesAllToolbarProps {
  external: boolean;
  counts: Readonly<Record<CirclesFilter, number>>;
  selecting: boolean;
  showSelect: boolean;
  showCreate: boolean;
  onFilterChange: (external: boolean) => void;
  onToggleSelecting: () => void;
  onCreate: () => void;
}

export const CirclesAllToolbar = ({
  external,
  counts,
  selecting,
  showSelect,
  showCreate,
  onFilterChange,
  onToggleSelecting,
  onCreate,
}: CirclesAllToolbarProps) => {
  const selected: CirclesFilter = external ? "external" : "all";

  return (
    <Stack.Toolbar placement="right">
      <Stack.Toolbar.Menu
        icon={NATIVE_ICONS["list-filter"]}
        iconRenderingMode="template"
        accessibilityLabel={m.circles_all_filter_trigger({ filter: FILTER_LABELS[selected]() })}
        title={m.circles_all_filter_label()}
      >
        {FILTERS.map((filter) => (
          <Stack.Toolbar.MenuAction
            key={filter}
            isOn={filter === selected}
            subtitle={counts[filter] > 0 ? String(counts[filter]) : undefined}
            onPress={() => {
              haptics.select();
              onFilterChange(filter === "external");
            }}
          >
            {FILTER_LABELS[filter]()}
          </Stack.Toolbar.MenuAction>
        ))}
      </Stack.Toolbar.Menu>
      <Stack.Toolbar.Button
        hidden={!showSelect}
        selected={selecting}
        icon={NATIVE_ICONS[selecting ? "check" : "list-checks"]}
        iconRenderingMode="template"
        accessibilityLabel={selecting ? m.common_actions_done() : m.circles_all_select()}
        onPress={onToggleSelecting}
      />
      <Stack.Toolbar.Button
        hidden={!showCreate}
        icon={NATIVE_ICONS.plus}
        iconRenderingMode="template"
        accessibilityLabel={m.circles_all_create()}
        onPress={onCreate}
      />
    </Stack.Toolbar>
  );
};
