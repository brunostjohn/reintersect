import type { Mark, Node } from "@tiptap/pm/model";
import { STORY_GATE_MARK } from "@reintersect/tiptap/isomorphic/story/attrs";
import {
  AddMarkStep,
  AddNodeMarkStep,
  RemoveMarkStep,
  RemoveNodeMarkStep,
  type Step,
  type Transform,
} from "@tiptap/pm/transform";
import { Array, Match, Option } from "effect";

const isGateMark = (mark: Mark) => mark.type.name === STORY_GATE_MARK;

const excludesGate = (mark: Mark) =>
  Option.exists(Option.fromNullable(mark.type.schema.marks[STORY_GATE_MARK]), (gate) =>
    mark.type.excludes(gate),
  );

const hasGateMark = (node: Node | null) =>
  Option.exists(Option.fromNullable(node), ({ marks }) => Array.some(marks, isGateMark));

const stripsGateMark = (step: Step, doc: Node) =>
  Match.value(step).pipe(
    Match.when(Match.instanceOf(RemoveMarkStep), ({ mark }) => isGateMark(mark)),
    Match.when(Match.instanceOf(RemoveNodeMarkStep), ({ mark }) => isGateMark(mark)),
    Match.when(
      Match.instanceOf(AddMarkStep),
      ({ from, to, mark }) =>
        excludesGate(mark) &&
        Option.exists(Option.fromNullable(doc.type.schema.marks[STORY_GATE_MARK]), (gate) =>
          doc.rangeHasMark(from, to, gate),
        ),
    ),
    Match.when(
      Match.instanceOf(AddNodeMarkStep),
      ({ pos, mark }) => excludesGate(mark) && hasGateMark(doc.nodeAt(pos)),
    ),
    Match.orElse(() => false),
  );

export const keepsGateMarks = (transform: Transform) =>
  !Array.some(transform.steps, (step, index) => stripsGateMark(step, transform.docs[index]));
