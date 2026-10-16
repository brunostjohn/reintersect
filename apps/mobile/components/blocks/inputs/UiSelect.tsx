import type { NodeRendererProps } from "@reintersect/tiptap/react-native";
import { m } from "@reintersect/copy/messages";
import { SelectAttrsSchema } from "@reintersect/tiptap/isomorphic/blockUi";
import { decodeAttrs, optionLabel } from "@reintersect/tiptap/isomorphic/blockUiView";
import { Option, Predicate } from "effect";
import { useMemo, useState } from "react";
import { View } from "react-native";
import { BlockLabel } from "@/components/blocks/core/BlockLabel";
import { ControlFootnote } from "@/components/blocks/core/feedback";
import { FieldError, FieldLabel } from "./Field";
import { OptionsSelect } from "./OptionsSelect";
import { SearchSelect } from "./SearchSelect";
import { useScopedInput } from "./useScopedInput";

export const UiSelect = ({ node }: NodeRendererProps) => {
  const select = useMemo(
    () => Option.getOrUndefined(decodeAttrs(SelectAttrsSchema, node.attrs)),
    [node],
  );
  const { session, store, form, feedback, writable, draft, error, reason, commit } = useScopedInput<
    string | null
  >(select);
  const [searchedLabels, setSearchedLabels] = useState<ReadonlyMap<string, string>>(
    () => new Map(),
  );
  const { mode } = session;

  if (!select) return null;

  const staticValue = select.scope === "shared" ? (select.value ?? null) : null;
  const interactiveValue = (): string | null => {
    if (form) return store.option(select.input) ?? select.value ?? null;
    if (select.scope === "viewer") {
      const own = session.viewerValue(select.input);

      return Predicate.isString(own) ? own : null;
    }
    return draft === undefined ? (select.value ?? null) : draft;
  };
  const value = mode.kind === "static" ? staticValue : interactiveValue();
  const authoredLabel = value === select.value ? select.selectedLabel : undefined;
  const valueLabel =
    value === null
      ? undefined
      : (optionLabel(select.options ?? [], value) ??
        searchedLabels.get(value) ??
        authoredLabel ??
        value);

  if (mode.kind === "static") {
    return valueLabel === undefined ? null : (
      <View className="min-w-0 gap-1.5">
        <FieldLabel label={select.label} />
        <BlockLabel
          labelRole="option"
          text={valueLabel}
          className="text-[13px] text-foreground/85"
        />
      </View>
    );
  }

  const { search } = select;
  const control = {
    label: select.label,
    text: valueLabel,
    placeholder: select.placeholder ?? m.integration_blocks_interactive_select_placeholder(),
    disabled: !writable,
    invalid: error !== undefined,
    value,
  };

  return (
    <View className="min-w-0">
      <View className="min-w-0 gap-1.5">
        <FieldLabel label={select.label} />
        {search ? (
          <SearchSelect
            {...control}
            suggestions={select.options ?? []}
            search={(query) => session.search(search.ref, query)}
            onChange={(option) => {
              setSearchedLabels((labels) => new Map(labels).set(option.value, option.label));
              void commit(option.value);
            }}
          />
        ) : (
          <OptionsSelect
            {...control}
            options={select.options ?? []}
            onChange={(next) => void commit(next)}
          />
        )}
        <FieldError error={error} />
      </View>
      <ControlFootnote feedback={feedback} reason={reason} />
    </View>
  );
};
