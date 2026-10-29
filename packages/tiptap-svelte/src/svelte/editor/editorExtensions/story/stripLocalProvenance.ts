import type { Mark, Slice } from "@tiptap/pm/model";
import type { EditorState, Transaction } from "@tiptap/pm/state";
import type { Mappable, StepMap } from "@tiptap/pm/transform";
import { Extension } from "@tiptap/core";
import { Plugin, PluginKey } from "@tiptap/pm/state";
import { Mapping } from "@tiptap/pm/transform";
import { Array, MutableRef, Option, pipe } from "effect";
import { isCompositionTransaction, isYjsTransaction } from "./transactionOrigin";

interface InsertedRange {
  readonly from: number;
  readonly to: number;
}

interface StripInsertedOptions {
  readonly transactions: ReadonlyArray<Transaction>;
  readonly oldState: EditorState;
  readonly newState: EditorState;
  readonly fromDocument: boolean;
}

const PROVENANCE_MARK = "provenance";

const PLACING_EVENTS: ReadonlySet<unknown> = new Set(["paste", "drop"]);

const APPENDED_TRANSACTION_META = "appendedTransaction";

const pendingCompositionKey = new PluginKey<ReadonlyArray<InsertedRange>>("stripLocalProvenance");

const rootTransaction = (transaction: Transaction) =>
  Option.getOrElse(
    Option.fromNullable<Transaction>(transaction.getMeta(APPENDED_TRANSACTION_META)),
    () => transaction,
  );

const fromComposition = (transaction: Transaction) =>
  isCompositionTransaction(rootTransaction(transaction));

const fromYjs = (transaction: Transaction) => isYjsTransaction(rootTransaction(transaction));

const mapRanges = (ranges: ReadonlyArray<InsertedRange>, mapping: Mappable) =>
  Array.filter(
    Array.map(ranges, ({ from, to }) => ({ from: mapping.map(from, 1), to: mapping.map(to, -1) })),
    ({ from, to }) => to > from,
  );

const rangesInsertedBy = (map: StepMap) => {
  const ranges: InsertedRange[] = [];

  map.forEach((_oldStart, _oldEnd, from, to) => {
    ranges.push({ from, to });
  });

  return ranges;
};

const insertedRanges = (transactions: ReadonlyArray<Transaction>) => {
  const maps = Array.flatMap(transactions, (transaction) => transaction.mapping.maps);
  const mapping = new Mapping(maps);

  return Array.flatMap(maps, (map, index) =>
    mapRanges(rangesInsertedBy(map), mapping.slice(index + 1)),
  );
};

const citationsIn = (slice: Slice) => {
  const marks: Mark[] = [];

  slice.content.descendants((node) => {
    marks.push(...Array.filter(node.marks, (mark) => mark.type.name === PROVENANCE_MARK));
  });

  return marks;
};

const sliceText = ({ content }: Slice) => content.textBetween(0, content.size, "", "");

const copiedFrom = (pasted: Slice, source: Slice) => {
  const known = citationsIn(source);

  return (
    sliceText(pasted) === sliceText(source) &&
    Array.every(citationsIn(pasted), (mark) => Array.some(known, (each) => each.eq(mark)))
  );
};

const placesSlice = (transactions: ReadonlyArray<Transaction>) =>
  Array.some(transactions, (transaction) => PLACING_EVENTS.has(transaction.getMeta("uiEvent")));

const stripInserted = ({
  transactions,
  oldState,
  newState,
  fromDocument,
}: StripInsertedOptions) => {
  if (Array.some(transactions, (tr) => fromYjs(tr) || fromComposition(tr))) {
    return null;
  }

  const batch = new Mapping(Array.flatMap(transactions, (transaction) => transaction.mapping.maps));
  const ranges = [
    ...mapRanges(pendingCompositionKey.getState(oldState) ?? [], batch),
    ...(fromDocument ? [] : insertedRanges(transactions)),
  ];

  return pipe(
    Option.fromNullable(newState.schema.marks[PROVENANCE_MARK]),
    Option.map((provenance) =>
      Array.reduce(ranges, newState.tr, (tr, { from, to }) =>
        tr.doc.rangeHasMark(from, to, provenance) ? tr.removeMark(from, to, provenance) : tr,
      ),
    ),
    Option.filter((tr) => tr.docChanged),
    Option.getOrNull,
  );
};

export const StripLocalProvenance = Extension.create({
  name: "stripLocalProvenance",

  addProseMirrorPlugins() {
    const copied = MutableRef.make(Option.none<Slice>());
    const sameDocument = MutableRef.make(false);

    return [
      new Plugin<ReadonlyArray<InsertedRange>>({
        key: pendingCompositionKey,
        state: {
          init: () => [],
          apply: (transaction, pending) => {
            if (fromComposition(transaction)) {
              return [...mapRanges(pending, transaction.mapping), ...insertedRanges([transaction])];
            }

            if (fromYjs(transaction)) return mapRanges(pending, transaction.mapping);

            return [];
          },
        },
        props: {
          transformCopied: (slice) => {
            MutableRef.set(copied, Option.some(slice));

            return slice;
          },
          transformPasted: (slice) => {
            MutableRef.set(
              sameDocument,
              Option.exists(MutableRef.get(copied), (source) => copiedFrom(slice, source)),
            );

            return slice;
          },
        },
        appendTransaction: (transactions, oldState, newState) =>
          stripInserted({
            transactions,
            oldState,
            newState,
            fromDocument: placesSlice(transactions) && MutableRef.getAndSet(sameDocument, false),
          }),
      }),
    ];
  },
});
