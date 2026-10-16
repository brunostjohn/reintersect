import type { ActionBlockInfo } from "#app/actionTypes";
import type { ActionRef } from "#components/handles";
import { Array, Option, Schema } from "effect";
import {
  Actions,
  Badge,
  Block,
  Button,
  Callout,
  Header,
  Icon,
  Progress,
  Row,
  Stack,
  Text,
} from "#components/index";

export const CHECKLIST_MAX_ITEMS = 25;

const ITEM_IN_LABEL_MAX = 18;

const GRAPHEMES = new Intl.Segmenter("en", { granularity: "grapheme" });

export const ChecklistItemSchema = Schema.Struct({
  id: Schema.String.pipe(Schema.minLength(1), Schema.maxLength(64)),
  label: Schema.String,
});

export const ChecklistPropsSchema = Schema.Struct({
  title: Schema.String,
  items: Schema.Array(ChecklistItemSchema).pipe(
    Schema.minItems(1),
    Schema.maxItems(CHECKLIST_MAX_ITEMS),
  ),
});

export const ChecklistStateSchema = Schema.Struct({ done: Schema.Array(Schema.String) });

export const ChecklistToggleSchema = Schema.Struct({ id: Schema.String });

export type ChecklistProps = typeof ChecklistPropsSchema.Type;

export type ChecklistState = typeof ChecklistStateSchema.Type;

export interface ChecklistLabels {
  readonly progress: (done: number, total: number) => string;
  readonly markDone: (item: string) => string;
  readonly undo: (item: string) => string;
  readonly complete: string;
  readonly reset: string;
  readonly confirmTitle: string;
  readonly unknownItem: string;
}

export const CHECKLIST_LABELS: ChecklistLabels = {
  progress: (done, total) => `${done} of ${total} done`,
  markDone: (item) => `Mark ${item} done`,
  undo: (item) => `Undo ${item}`,
  complete: "Everything on this list is done.",
  reset: "Start over",
  confirmTitle: "Clear every checked item?",
  unknownItem: "That item is no longer on this list.",
};

export const CHECKLIST_INITIAL_STATE: ChecklistState = { done: [] };

const itemsOf = (block: ActionBlockInfo | undefined) =>
  Option.match(Schema.decodeUnknownOption(ChecklistPropsSchema)(block?.props), {
    onNone: () => [],
    onSome: ({ items }) => items,
  });

export interface ToggleItemOptions {
  readonly id: string;
  readonly state: ChecklistState;
  readonly block: ActionBlockInfo | undefined;
  readonly labels: ChecklistLabels;
}

export const toggleItem = ({ block, id, labels, state }: ToggleItemOptions) => {
  const items = itemsOf(block);

  if (!Array.some(items, (item) => item.id === id)) {
    return { notice: { tone: "warning" as const, text: labels.unknownItem } };
  }

  const done = Array.contains(state.done, id)
    ? Array.filter(state.done, (doneId) => doneId !== id)
    : Array.append(state.done, id);
  const finished = Array.every(items, (item) => Array.contains(done, item.id));

  return finished
    ? { state: { done }, notice: { tone: "success" as const, text: labels.complete } }
    : { state: { done } };
};

export interface ChecklistViewProps {
  readonly props: ChecklistProps;
  readonly state: ChecklistState;
  readonly actions: {
    readonly toggle: { readonly with: (args: { readonly id: string }) => ActionRef<false> };
    readonly reset: ActionRef<true>;
  };
  readonly labels: ChecklistLabels;
}

const shortItem = (label: string) => {
  const graphemes = Array.map(
    Array.fromIterable(GRAPHEMES.segment(label)),
    ({ segment }) => segment,
  );

  return graphemes.length <= ITEM_IN_LABEL_MAX
    ? label
    : `${Array.join(Array.take(graphemes, ITEM_IN_LABEL_MAX - 1), "").trimEnd()}…`;
};

interface ChecklistRowProps {
  readonly item: ChecklistProps["items"][number];
  readonly checked: boolean;
  readonly toggle: ChecklistViewProps["actions"]["toggle"];
  readonly labels: ChecklistLabels;
}

const ChecklistRow = ({ checked, item, labels, toggle }: ChecklistRowProps) => (
  <Row>
    <Text muted={checked}>
      <Icon name={checked ? "circle-check" : "circle"} /> {item.label}
    </Text>
    <Button
      iconOnly
      icon={checked ? "rotate-ccw" : "check"}
      label={checked ? labels.undo(shortItem(item.label)) : labels.markDone(shortItem(item.label))}
      action={toggle.with({ id: item.id })}
    />
  </Row>
);

export const ChecklistView = ({ actions, labels, props, state }: ChecklistViewProps) => {
  const done = Array.filter(props.items, (item) => Array.contains(state.done, item.id)).length;
  const total = props.items.length;
  const progress = labels.progress(done, total);

  return (
    <Block summary={`${props.title}: ${progress}`}>
      <Header
        trailing={
          done === total ? (
            <Badge label={`${done}/${total}`} tone="success" />
          ) : (
            <Badge label={`${done}/${total}`} />
          )
        }
      >
        {props.title}
      </Header>
      <Progress value={done} max={total} />
      <Stack>
        {Array.map(props.items, (item) =>
          ChecklistRow({
            item,
            checked: Array.contains(state.done, item.id),
            toggle: actions.toggle,
            labels,
          }),
        )}
      </Stack>
      {done === total ? (
        <Callout tone="success">
          <Text>{labels.complete}</Text>
        </Callout>
      ) : null}
      {done === 0 ? null : (
        <Actions>
          <Button
            label={labels.reset}
            action={actions.reset}
            confirm={{ title: labels.confirmTitle }}
          />
        </Actions>
      )}
    </Block>
  );
};
