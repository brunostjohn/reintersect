import type { Prompt } from "@effect/ai";
import type { ConnectorToolHit } from "./catalogIndex";
import type { ConnectorSearchQuery } from "./searchRank";
import { Array, HashSet, Option, pipe, Schema, String } from "effect";
import { untrustedContent } from "#utils/untrustedContent";
import { firstSentence } from "./catalogDocuments";

export const RERANK_CANDIDATES = 20;

export const RERANK_PICKS = 5;

export const RERANK_SYSTEM_PROMPT =
  "You pick tools for an agent. Return the numbers of up to 5 candidates the agent should call for the task, best first. Prefer the tool that directly does the task; rank a lookup or list tool first only when the task asks for it. Use only the given numbers.";

const CARD_DESCRIPTION_MAX_CHARS = 160;

const CARD_ARGUMENT_LIMIT = 12;

export const RerankOrder = Schema.Struct({
  order: Schema.Array(Schema.Int).pipe(Schema.maxItems(RERANK_PICKS)),
});

const cardDescription = (hit: ConnectorToolHit) => {
  const text = firstSentence(hit.description, CARD_DESCRIPTION_MAX_CHARS);

  return hit.source === "mcp" ? untrustedContent({ source: hit.toolkitName, text }) : text;
};

export const rerankCard = (hit: ConnectorToolHit, index: number) => {
  const names = Array.take(hit.argumentNames, CARD_ARGUMENT_LIMIT);
  const args = names.length === 0 ? "" : ` Args: ${Array.join(names, ", ")}`;

  return `${index + 1}. ${hit.slug} (${hit.toolkitName}) ${hit.name}: ${cardDescription(hit)}${args}`;
};

export interface RerankPromptOptions {
  readonly query: ConnectorSearchQuery;
  readonly candidates: ReadonlyArray<ConnectorToolHit>;
}

export const rerankUserMessage = ({ query, candidates }: RerankPromptOptions) =>
  Array.join(
    [
      `Task: ${query.use_case}`,
      ...pipe(
        Option.fromNullable(query.known_fields),
        Option.filter(String.isNonEmpty),
        Option.match({ onNone: () => [], onSome: (fields) => [`Known fields: ${fields}`] }),
      ),
      "Candidates:",
      ...Array.map(candidates, rerankCard),
    ],
    "\n",
  );

export const rerankPrompt = (options: RerankPromptOptions): Prompt.RawInput => [
  { role: "system", content: RERANK_SYSTEM_PROMPT },
  { role: "user", content: rerankUserMessage(options) },
];

export const validPicks = (order: ReadonlyArray<number>, candidateCount: number) =>
  pipe(
    order,
    Array.filter((pick) => pick >= 1 && pick <= candidateCount),
    Array.dedupe,
    Array.take(RERANK_PICKS),
    Option.liftPredicate(Array.isNonEmptyReadonlyArray),
  );

export const applyPicks = (hits: ReadonlyArray<ConnectorToolHit>, picks: ReadonlyArray<number>) => {
  const candidates = Array.take(hits, RERANK_CANDIDATES);
  const chosen = Array.filterMap(picks, (pick) => Array.get(candidates, pick - 1));
  const chosenSlugs = HashSet.fromIterable(Array.map(chosen, (hit) => hit.slug));

  return [
    ...chosen,
    ...Array.filter(candidates, (hit) => !HashSet.has(chosenSlugs, hit.slug)),
    ...Array.drop(hits, RERANK_CANDIDATES),
  ];
};
