import type { ListKind } from "@reintersect/tiptap/isomorphic/blockUiView";
import type { ReactNode } from "react";
import { LIST_GRID, LIST_STACK_BELOW_PX } from "@reintersect/tiptap/isomorphic/blockUiView";
import { cn, Text } from "@reintersect/ui-react-native";
import { Array, Match } from "effect";
import { createContext, useContext, useMemo } from "react";
import { Pressable, View } from "react-native";
import { BlockGlyph } from "@/components/blocks/core/BlockGlyph";
import { LabelRevealContext, useLabelReveal } from "@/components/blocks/core/BlockLabel";
import { InertContext } from "@/components/blocks/core/inert";
import { ShowMoreHostContext, useShowMoreHost } from "@/components/blocks/core/ShowMore";
import { BLOCK_UI_TYPE } from "@/components/blocks/core/type";
import { useBlockOpenLink } from "@/components/blocks/core/useBlockOpenLink";
import { useMeasuredWidth } from "@/components/blocks/core/width";
import { useTheme } from "@/hooks/useTheme";

const LINE_HEIGHT_PX = 20;

const LINK_GLYPH_PX = 14;

const STEP_GLYPH_TOP = (LINE_HEIGHT_PX - LIST_GRID.steps.glyphPx) / 2;

const STEP_CONNECTOR = {
  top: STEP_GLYPH_TOP + LIST_GRID.steps.glyphPx + LIST_GRID.steps.connectorGapPx,
  bottom: LIST_GRID.steps.connectorGapPx - STEP_GLYPH_TOP - LIST_GRID.steps.rowGapPx,
  left: (LIST_GRID.steps.glyphPx - 1) / 2,
};

const ROW_GAP_PX = {
  items: LIST_GRID.items.rowGapPx,
  facts: LIST_GRID.facts.rowGapPx,
  meta: LIST_GRID.meta.rowGapPx,
  steps: LIST_GRID.steps.rowGapPx,
} as const satisfies { readonly [Kind in ListKind]: number };

const percentOf = (fraction: number): `${number}%` => `${fraction * 100}%`;

const FACT_LABEL_STYLE = {
  width: percentOf(LIST_GRID.facts.labelMaxFraction),
  minWidth: LIST_GRID.facts.labelMinPx,
};

const TRAILING_STYLE = { maxWidth: percentOf(LIST_GRID.items.trailingMaxFraction) };

interface ListGridState {
  readonly kind: ListKind;
  readonly stacked: boolean;
  readonly reservesLeading: boolean;
  readonly inline: boolean;
}

const ListGridContext = createContext<ListGridState>({
  kind: "items",
  stacked: false,
  reservesLeading: false,
  inline: false,
});

const MetaRun = ({ children }: { readonly children: ReactNode }) =>
  Array.flatMap(Array.ensure(children), (child, index) =>
    index === 0
      ? [child]
      : [
          <Text
            // biome-ignore lint/suspicious/noArrayIndexKey: separators sit between positional meta items
            key={`separator-${index}`}
            importantForAccessibility="no"
            accessibilityElementsHidden
            className={BLOCK_UI_TYPE.meta}
          >
            {LIST_GRID.meta.separator}
          </Text>,
          child,
        ],
  );

export interface BlockListGridProps {
  readonly kind: ListKind;
  readonly id?: string;
  readonly label?: string;
  readonly reservesLeading?: boolean;
  readonly inline?: boolean;
  readonly children: ReactNode;
}

export const BlockListGrid = ({
  kind,
  id,
  label,
  reservesLeading = false,
  inline = false,
  children,
}: BlockListGridProps) => {
  const { width, onLayout } = useMeasuredWidth();
  const stacked = width < LIST_STACK_BELOW_PX;
  const state = useMemo(
    () => ({ kind, stacked, reservesLeading, inline }),
    [kind, stacked, reservesLeading, inline],
  );

  return (
    <ListGridContext value={state}>
      <View
        nativeID={id}
        role="list"
        aria-label={label}
        onLayout={onLayout}
        className={cn("min-w-0", kind === "meta" && "flex-row flex-wrap items-center")}
        style={{ rowGap: ROW_GAP_PX[kind] }}
      >
        {kind === "meta" ? <MetaRun>{children}</MetaRun> : children}
      </View>
    </ListGridContext>
  );
};

interface RowSlotsProps {
  readonly state: ListGridState;
  readonly leading?: ReactNode;
  readonly title: ReactNode;
  readonly description?: ReactNode;
  readonly trailing?: ReactNode;
  readonly linked: boolean;
  readonly titleId: string;
}

const LinkGlyph = () => {
  const theme = useTheme();

  return <BlockGlyph name="arrow-up-right" size={LINK_GLYPH_PX} color={theme.mutedForeground} />;
};

const ItemSlots = ({
  state,
  leading,
  title,
  description,
  trailing,
  linked,
  titleId,
}: RowSlotsProps) => (
  <>
    {state.reservesLeading ? (
      <View
        className="h-5 shrink-0 items-center justify-center"
        style={{ width: LIST_GRID.items.leadingPx }}
      >
        {leading}
      </View>
    ) : null}
    <View nativeID={titleId} className="min-w-0 flex-1">
      {title}
      {description}
      {state.stacked && trailing !== undefined ? <View className="mt-0.5">{trailing}</View> : null}
    </View>
    {(trailing !== undefined && !state.stacked) || linked ? (
      <View className="min-h-5 shrink-0 flex-row items-center gap-1" style={TRAILING_STYLE}>
        {state.stacked ? null : trailing}
        {linked ? <LinkGlyph /> : null}
      </View>
    ) : null}
  </>
);

const FactSlots = ({ state, title, description, titleId }: RowSlotsProps) =>
  state.inline ? (
    <>
      <View nativeID={titleId} className="max-w-full">
        {title}
      </View>
      <View className="min-w-0 max-w-full">{description}</View>
    </>
  ) : (
    <>
      <View nativeID={titleId} style={state.stacked ? undefined : FACT_LABEL_STYLE}>
        {title}
      </View>
      <View className="min-w-0 flex-1">{description}</View>
    </>
  );

const StepSlots = ({ leading, title, description, titleId }: RowSlotsProps) => (
  <>
    <View
      className="h-5 shrink-0 items-center justify-center"
      style={{ width: LIST_GRID.steps.glyphPx }}
    >
      {leading}
    </View>
    <View nativeID={titleId} className="min-w-0 flex-1">
      {title}
      {description}
    </View>
  </>
);

const rowClassOf = (state: ListGridState) =>
  Match.value(state).pipe(
    Match.when({ kind: "facts", inline: true }, () => "min-w-0 flex-row flex-wrap items-baseline"),
    Match.when({ kind: "facts", stacked: true }, () => "min-w-0 gap-0.5"),
    Match.orElse(() => "min-w-0 flex-row items-start"),
  );

const COLUMN_GAP_PX = {
  items: LIST_GRID.items.columnGapPx,
  facts: LIST_GRID.facts.columnGapPx,
  meta: 0,
  steps: LIST_GRID.items.columnGapPx,
} as const satisfies { readonly [Kind in ListKind]: number };

const HOSTED_TOGGLE_INDENT = {
  paddingLeft: LIST_GRID.items.leadingPx + LIST_GRID.items.columnGapPx,
} as const;

export interface BlockListRowProps {
  readonly leading?: ReactNode;
  readonly title: ReactNode;
  readonly description?: ReactNode;
  readonly trailing?: ReactNode;
  readonly href?: string;
  readonly titleId: string;
  readonly connector?: boolean;
}

export const BlockListRow = ({ href, connector = false, ...slots }: BlockListRowProps) => {
  const state = useContext(ListGridContext);
  const openLink = useBlockOpenLink();
  const { reveal, onLongPress } = useLabelReveal();
  const { host, toggle } = useShowMoreHost();
  const props = { ...slots, state, linked: href !== undefined };
  const body = Match.value(state.kind).pipe(
    Match.when("facts", () => <FactSlots {...props} />),
    Match.when("steps", () => <StepSlots {...props} />),
    Match.orElse(() => <ItemSlots {...props} />),
  );
  const style = { columnGap: COLUMN_GAP_PX[state.kind] };

  if (href === undefined) {
    return (
      <View role="listitem" className={rowClassOf(state)} style={style}>
        {connector ? <View className="absolute w-px bg-border" style={STEP_CONNECTOR} /> : null}
        {body}
      </View>
    );
  }

  return (
    <View role="listitem" className="min-w-0">
      <ShowMoreHostContext value={host}>
        <LabelRevealContext value={reveal}>
          <Pressable
            accessibilityRole="link"
            accessibilityLabelledBy={slots.titleId}
            onPress={() => openLink(href)}
            onLongPress={onLongPress}
            className={cn(
              rowClassOf(state),
              "-mx-1.5 rounded-md px-1.5 active:bg-foreground/[0.05]",
            )}
            style={style}
          >
            <InertContext value={true}>{body}</InertContext>
          </Pressable>
        </LabelRevealContext>
      </ShowMoreHostContext>
      {toggle === null ? null : (
        <View style={state.reservesLeading ? HOSTED_TOGGLE_INDENT : undefined}>{toggle}</View>
      )}
    </View>
  );
};
