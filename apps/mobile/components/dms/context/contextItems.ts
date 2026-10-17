import type {
  ContextAgentChat,
  ContextCall,
  ContextCircle,
  ContextDecision,
  ContextMemory,
  ContextPromise,
  ContextWaiting,
  DmContextSections,
} from "./types";
import { Array } from "effect";
import { CONTEXT_SECTION_LIMITS, sectionOverflow } from "./contextRows";

export type ContextSectionName =
  | "call"
  | "promises"
  | "waiting"
  | "decisions"
  | "agentChats"
  | "circles"
  | "memory";

export type ContextSpacing = "section" | "inner" | "none";

type ContextRowItem =
  | { readonly kind: "call"; readonly key: string; readonly call: ContextCall }
  | { readonly kind: "promise"; readonly key: string; readonly promise: ContextPromise }
  | { readonly kind: "waiting"; readonly key: string; readonly waiting: ContextWaiting }
  | { readonly kind: "decision"; readonly key: string; readonly decision: ContextDecision }
  | { readonly kind: "agentChat"; readonly key: string; readonly agentChat: ContextAgentChat }
  | { readonly kind: "circle"; readonly key: string; readonly circle: ContextCircle }
  | { readonly kind: "memory"; readonly key: string; readonly memory: ContextMemory };

type ContextChromeItem =
  | {
      readonly kind: "header";
      readonly key: string;
      readonly section: ContextSectionName;
      readonly count: number | null;
    }
  | {
      readonly kind: "more";
      readonly key: string;
      readonly section: ContextSectionName;
      readonly overflow: number;
      readonly expanded: boolean;
    }
  | { readonly kind: "note"; readonly key: string; readonly section: ContextSectionName };

export type DmContextItem = (ContextRowItem | ContextChromeItem) & {
  readonly spacing: ContextSpacing;
};

interface ContextSectionSpec {
  readonly name: ContextSectionName;
  readonly rows: ReadonlyArray<ContextRowItem>;
  readonly count: number;
  readonly limit?: number;
  readonly note?: boolean;
}

export interface ContextItemsOptions {
  readonly sections: DmContextSections;
  readonly expanded: ReadonlySet<ContextSectionName>;
}

const sectionItems = (
  { name, rows, count, limit, note = false }: ContextSectionSpec,
  expanded: ReadonlySet<ContextSectionName>,
): ReadonlyArray<DmContextItem> => {
  if (rows.length === 0) return [];

  const open = expanded.has(name);
  const overflow = sectionOverflow(rows.length, limit);
  const shown = limit === undefined || open ? rows : Array.take(rows, limit);
  const more: ReadonlyArray<DmContextItem> =
    overflow > 0
      ? [
          {
            kind: "more",
            key: `${name}:more`,
            section: name,
            overflow,
            expanded: open,
            spacing: "inner",
          },
        ]
      : [];
  const footnote: ReadonlyArray<DmContextItem> = note
    ? [{ kind: "note", key: `${name}:note`, section: name, spacing: "inner" }]
    : [];

  return [
    {
      kind: "header",
      key: `${name}:header`,
      section: name,
      count: count > 0 ? count : null,
      spacing: "section",
    },
    ...Array.map(
      shown,
      (row, index): DmContextItem => ({ ...row, spacing: index === 0 ? "inner" : "none" }),
    ),
    ...more,
    ...footnote,
  ];
};

export const contextItems = ({ sections, expanded }: ContextItemsOptions) =>
  Array.flatMap(
    [
      {
        name: "call",
        rows: Array.map(Array.fromNullable(sections.call), (call) => ({
          kind: "call" as const,
          key: `call:${call.id}`,
          call,
        })),
        count: 0,
      },
      {
        name: "promises",
        rows: Array.map(sections.promises, (promise) => ({
          kind: "promise" as const,
          key: `promises:${promise.id}`,
          promise,
        })),
        count: Array.filter(sections.promises, ({ state }) => state === "open").length,
        limit: CONTEXT_SECTION_LIMITS.promises,
      },
      {
        name: "waiting",
        rows: Array.map(sections.waiting, (waiting) => ({
          kind: "waiting" as const,
          key: `waiting:${waiting.id}`,
          waiting,
        })),
        count: sections.waiting.length,
        limit: CONTEXT_SECTION_LIMITS.waiting,
      },
      {
        name: "decisions",
        rows: Array.map(sections.decisions, (decision) => ({
          kind: "decision" as const,
          key: `decisions:${decision.id}`,
          decision,
        })),
        count: sections.decisions.length,
        limit: CONTEXT_SECTION_LIMITS.decisions,
      },
      {
        name: "agentChats",
        rows: Array.map(sections.agentChats, (agentChat) => ({
          kind: "agentChat" as const,
          key: `agentChats:${agentChat.id}`,
          agentChat,
        })),
        count: sections.agentChats.length,
        limit: CONTEXT_SECTION_LIMITS.agentChats,
      },
      {
        name: "circles",
        rows: Array.map(sections.circles, (circle) => ({
          kind: "circle" as const,
          key: `circles:${circle.id}`,
          circle,
        })),
        count: sections.circles.length,
        limit: CONTEXT_SECTION_LIMITS.circles,
      },
      {
        name: "memory",
        rows: Array.map(sections.memories, (memory) => ({
          kind: "memory" as const,
          key: `memory:${memory.id}`,
          memory,
        })),
        count: sections.memories.length,
        limit: CONTEXT_SECTION_LIMITS.memory,
        note: true,
      },
    ] satisfies ReadonlyArray<ContextSectionSpec>,
    (spec) => sectionItems(spec, expanded),
  );

export const toggleSection = (
  expanded: ReadonlySet<ContextSectionName>,
  section: ContextSectionName,
) =>
  new Set(
    expanded.has(section)
      ? Array.filter([...expanded], (name) => name !== section)
      : [...expanded, section],
  );
