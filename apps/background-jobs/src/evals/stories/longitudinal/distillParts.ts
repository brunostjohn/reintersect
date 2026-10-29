import type { StoryGate } from "@reintersect/effect/schema";
import type { Node } from "@tiptap/pm/model";
import type { DistillTaskAnswer } from "#evals/stories/longitudinal/types";
import type { GuidanceGate, HistoryEra } from "#stories/distill/types";
import { StoryGateSchema } from "@reintersect/effect/schema";
import { STORY_GATE_MARK, STORY_NODE } from "@reintersect/tiptap/isomorphic/story/attrs";
import { Array, Either, Option, Order, Schema } from "effect";

const HISTORY_LEAD = /^(?:[A-Z][a-z]{2} \d{1,2}, \d{4}|[A-Z][a-z]{2} \d{4}|Q[1-4] \d{4}|\d{4}): /;

export interface DistillCall {
  readonly kind: "eras" | "guidance";
  readonly gateKey: string;
  readonly promptChars: number;
  readonly model: string;
  readonly costUsd: number | null;
  readonly latencyMs: number;
  readonly failed: boolean;
}

export interface DistillDocReport {
  readonly gateKey: string;
  readonly eras: number;
  readonly folded: number;
  readonly dropped: number;
}

const nodeGates = (node: Node): ReadonlyArray<StoryGate> => [
  ...Option.toArray(
    Option.filter(
      Schema.decodeUnknownOption(StoryGateSchema)(node.attrs.gate),
      () => node.type.name === STORY_NODE.privateSection,
    ),
  ),
  ...Array.filterMap(node.marks, (mark) =>
    Option.filter(
      Schema.decodeUnknownOption(StoryGateSchema)(mark.attrs.gate),
      () => mark.type.name === STORY_GATE_MARK,
    ),
  ),
  ...Array.flatMap(node.children, nodeGates),
];

export const docGates = (core: Node) => Array.sort(Array.dedupe(nodeGates(core)), Order.string);

export const oracleEras = (eras: ReadonlyArray<HistoryEra>) => ({
  eras: Array.map(eras, ({ key, entries, cites }) => ({
    era: key,
    sentences: [
      {
        text: Array.headNonEmpty(entries).text.replace(HISTORY_LEAD, ""),
        cite: Array.take(cites, 1),
      },
    ],
  })),
});

export const oracleGuidance = ({ lines, steers }: GuidanceGate) => ({
  keep: Array.map(lines, ({ key }) => key),
  update: [],
  add: Array.filterMap(steers, (steer, index) =>
    Option.liftPredicate(
      {
        kind: "instruction" as const,
        text: `Keep ${steer.name}'s change ${index + 1} unless newer evidence contradicts it.`,
        steerIds: [steer.key],
      },
      () => steer.kind !== "guidanceEdit",
    ),
  ),
  retire: [],
  memoryFacts: [],
});

interface CallOfOptions<A> {
  readonly kind: DistillCall["kind"];
  readonly gateKey: string;
  readonly prompt: { readonly instructions: string; readonly user: string };
  readonly answer: DistillTaskAnswer<A>;
}

export const callOf = <A>({ kind, gateKey, prompt, answer }: CallOfOptions<A>): DistillCall => {
  const promptChars = prompt.instructions.length + prompt.user.length;

  return Either.match(answer, {
    onLeft: (error) => ({
      kind,
      gateKey,
      promptChars,
      model: error.model,
      costUsd: error.costUsd,
      latencyMs: 0,
      failed: true,
    }),
    onRight: ({ model, costUsd, latencyMs }) => ({
      kind,
      gateKey,
      promptChars,
      model,
      costUsd,
      latencyMs,
      failed: false,
    }),
  });
};
