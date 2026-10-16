import type { StepAttrs } from "@reintersect/tiptap/isomorphic/blockUi";
import type { NodeRendererProps } from "@reintersect/tiptap/react-native";
import { m } from "@reintersect/copy/messages";
import {
  FactAttrsSchema,
  MetaItemAttrsSchema,
  StepAttrsSchema,
} from "@reintersect/tiptap/isomorphic/blockUi";
import { decodeAttrs, statusText } from "@reintersect/tiptap/isomorphic/blockUiView";
import { cn, Text, TextClassContext } from "@reintersect/ui-react-native";
import { Match, Option } from "effect";
import { useId } from "react";
import { View } from "react-native";
import { BlockIcon } from "@/components/blocks/core/BlockIcon";
import { BlockLabel } from "@/components/blocks/core/BlockLabel";
import { StatusIcon } from "@/components/blocks/core/StatusIcon";
import { plainTextOf } from "@/components/blocks/core/text";
import { useToneInk } from "@/components/blocks/core/tones";
import { BLOCK_UI_TYPE } from "@/components/blocks/core/type";
import { CodeChipContext } from "@/components/blocks/text/CodeMark";
import { BlockListGrid, BlockListRow } from "./BlockListGrid";
import { ListPreview } from "./ListPreview";

export const MetaListNode = ({ children }: NodeRendererProps) => (
  <BlockListGrid kind="meta">{children}</BlockListGrid>
);

export const MetaItemNode = ({ node, children }: NodeRendererProps) => {
  const ink = useToneInk("neutral");
  const icon = Option.getOrUndefined(decodeAttrs(MetaItemAttrsSchema, node.attrs))?.icon;

  return (
    <View role="listitem" className="min-w-0 max-w-full shrink flex-row items-center gap-1.5">
      {icon === undefined ? null : <BlockIcon name={icon} size={14} color={ink} />}
      <TextClassContext value={BLOCK_UI_TYPE.meta}>
        <CodeChipContext value={false}>
          <BlockLabel labelRole="meta" text={plainTextOf(node)}>
            {children}
          </BlockLabel>
        </CodeChipContext>
      </TextClassContext>
    </View>
  );
};

export const FactsNode = ({ node, children }: NodeRendererProps) => (
  <ListPreview
    node={node}
    list={(content) => <BlockListGrid kind="facts">{content}</BlockListGrid>}
  >
    {children}
  </ListPreview>
);

export const FactNode = ({ node, children }: NodeRendererProps) => {
  const titleId = useId();

  return Option.match(decodeAttrs(FactAttrsSchema, node.attrs), {
    onNone: () => null,
    onSome: ({ label }) => (
      <BlockListRow
        titleId={titleId}
        title={<BlockLabel labelRole="meta" text={label} className={BLOCK_UI_TYPE.meta} />}
        description={
          <CodeChipContext value={false}>
            <Text className={BLOCK_UI_TYPE.body}>{children}</Text>
          </CodeChipContext>
        }
      />
    ),
  });
};

export const StepsNode = ({ node, children }: NodeRendererProps) => (
  <ListPreview
    node={node}
    list={(content) => (
      <BlockListGrid kind="steps" label={m.integration_blocks_data_steps_label()}>
        {content}
      </BlockListGrid>
    )}
  >
    {children}
  </ListPreview>
);

const stepTitleClass = (state: StepAttrs["state"]) =>
  Match.value(state).pipe(
    Match.when(
      (current) => current === "running" || current === "failure",
      () => BLOCK_UI_TYPE.label,
    ),
    Match.when(
      (current) => current === "success" || current === "done" || current === "skipped",
      () => cn(BLOCK_UI_TYPE.body, "text-tone-neutral"),
    ),
    Match.orElse(() => BLOCK_UI_TYPE.body),
  );

interface StepProps {
  readonly attrs: StepAttrs;
  readonly last: boolean;
}

const Step = ({ attrs, last }: StepProps) => {
  const titleId = useId();

  return (
    <BlockListRow
      titleId={titleId}
      connector={!last}
      leading={
        <View
          accessible
          accessibilityRole="image"
          accessibilityLabel={statusText({ state: attrs.state }).spoken}
        >
          <StatusIcon state={attrs.state} size={16} />
        </View>
      }
      title={
        <BlockLabel labelRole="title" text={attrs.label} className={stepTitleClass(attrs.state)} />
      }
      description={
        attrs.description === undefined ? undefined : (
          <BlockLabel
            labelRole="description"
            text={attrs.description}
            className={BLOCK_UI_TYPE.meta}
            boxClassName="mt-0.5 min-w-0"
          />
        )
      }
    />
  );
};

export const StepNode = ({ node, parent }: NodeRendererProps) =>
  Option.match(decodeAttrs(StepAttrsSchema, node.attrs), {
    onNone: () => null,
    onSome: (attrs) => <Step attrs={attrs} last={parent?.content?.at(-1) === node} />,
  });
