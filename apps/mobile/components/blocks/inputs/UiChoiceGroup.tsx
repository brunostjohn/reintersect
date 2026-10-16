import type { ChoiceOptionView } from "@reintersect/tiptap/isomorphic/blockUiView";
import type { NodeRendererProps } from "@reintersect/tiptap/react-native";
import type { ChoiceInputs } from "./types";
import { m } from "@reintersect/copy/messages";
import { ChoiceAttrsSchema, ChoiceGroupAttrsSchema } from "@reintersect/tiptap/isomorphic/blockUi";
import {
  childAttrs,
  choiceAppearance,
  choiceResults,
  decodeAttrs,
  selectionOf,
  toggleSelection,
} from "@reintersect/tiptap/isomorphic/blockUiView";
import { Text } from "@reintersect/ui-react-native";
import { Array, Option } from "effect";
import { useMemo } from "react";
import { Pressable, View } from "react-native";
import { ControlFootnote } from "@/components/blocks/core/feedback";
import { haptics } from "@/lib/haptics";
import { ChoiceChips } from "./ChoiceChips";
import { ChoiceList } from "./ChoiceList";
import { ChoiceSegments } from "./ChoiceSegments";
import { FieldError, FieldLabel } from "./Field";
import { useScopedInput } from "./useScopedInput";

const APPEARANCES = {
  list: ChoiceList,
  segmented: ChoiceSegments,
  chips: ChoiceChips,
} as const;

export const UiChoiceGroup = ({ node }: NodeRendererProps) => {
  const group = useMemo(
    () => Option.getOrUndefined(decodeAttrs(ChoiceGroupAttrsSchema, node.attrs)),
    [node],
  );
  const choices = useMemo(
    () => Array.filterMap(childAttrs(node), (attrs) => decodeAttrs(ChoiceAttrsSchema, attrs)),
    [node],
  );
  const { session, store, form, feedback, writable, draft, error, reason, commit } =
    useScopedInput<ReadonlyArray<string>>(group);
  const { mode } = session;

  if (!group || choices.length === 0) return null;

  const multiple = group.multiple === true;
  const viewerScoped = group.scope === "viewer" && !form;

  const selectedValues = (): ReadonlyArray<string> => {
    if (mode.kind === "static") return group.scope === "shared" ? (group.value ?? []) : [];
    if (form) return store.choices(group.input) ?? group.value ?? [];
    if (group.scope === "viewer") return selectionOf(session.viewerValue(group.input));
    return draft ?? group.value ?? [];
  };
  const selected = selectedValues();

  const results = choiceResults({
    choices,
    source: group.results,
    tallies: session.tallies(group.input),
    anonymous: group.anonymous === true,
    multiple,
    final: session.block?.final === true,
    viewer: session.viewer,
    selected: viewerScoped && mode.kind !== "static" ? selected : undefined,
  });
  const options = Array.map(
    choices,
    (choice): ChoiceOptionView => ({
      value: choice.value,
      label: choice.label,
      description: choice.description,
      result: results?.byValue[choice.value],
    }),
  );
  const canClear = writable && group.clearable === true && !multiple && selected.length > 0;
  const awaitingTallies =
    results === undefined && group.results === "host" && !(group.anonymous === true && multiple);

  const press = (value: string) => {
    const checked = !Array.contains(selected, value);

    if (!(multiple || checked)) return;
    haptics.select();
    void commit(toggleSelection({ selected, value, checked, multiple }));
  };

  const inputs: ChoiceInputs | undefined =
    mode.kind === "static" ? undefined : { multiple, enabled: writable, onPress: press };
  const Appearance =
    APPEARANCES[
      choiceAppearance({
        preferred: group.appearance,
        labels: Array.map(choices, (choice) => choice.label),
      })
    ];

  return (
    <View className="min-w-0">
      <FieldLabel label={group.label} className="mb-2" />
      <Appearance options={options} selected={selected} inputs={inputs} />
      {results?.respondents !== undefined || canClear || awaitingTallies ? (
        <View testID="choiceRespondents" className="mt-1.5 min-h-7 flex-row items-center gap-2">
          {results?.respondents === undefined ? null : (
            <Text className="text-muted-foreground text-xs tabular-nums">
              {m.integration_blocks_interactive_choice_respondents({ count: results.respondents })}
            </Text>
          )}
          {canClear ? (
            <Pressable
              accessibilityRole="button"
              onPress={() => void commit([])}
              className="-mr-1.5 ml-auto min-h-10 flex-row items-center rounded-md px-1.5 active:bg-foreground/[0.06]"
            >
              <Text className="text-[13px] text-muted-foreground">{m.common_actions_clear()}</Text>
            </Pressable>
          ) : null}
        </View>
      ) : null}
      <FieldError error={error} className="mt-1.5" />
      <ControlFootnote feedback={feedback} reason={reason} />
    </View>
  );
};
