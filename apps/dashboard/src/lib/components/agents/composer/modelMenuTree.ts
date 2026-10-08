import type { ModelDetails } from "@reintersect/effect/schema";
import type {
  ModelMenuBranch,
  ModelMenuFamilyBranch,
  ModelMenuLeaf,
  ModelMenuNode,
  ModelProvider,
} from "./types";
import { m } from "@reintersect/copy/messages";
import { Array, Match, Option, Order, pipe, Record } from "effect";

export const FIXTURE_MODEL_PREFIX = "fixture:";

const CLAUDE_LABEL_PREFIX = "Claude ";
const FIXTURE_LABEL_PREFIX = "Fixture: ";
const CLAUDE_FAMILIES_BY_CAPABILITY = ["Fable", "Opus", "Sonnet", "Haiku"];
const CLAUDE_FAMILY_TOKENS = ["fable", "opus", "sonnet", "haiku"];
const GPT_VERSION_PATTERN = /^gpt-(\d+(?:\.\d+)?)/i;
const GPT_FAMILY_PATTERN = /^GPT-(\d+(?:\.\d+)?)$/;

const isFixtureModel = (model: ModelDetails) => model.id.startsWith(FIXTURE_MODEL_PREFIX);

const isBranch = (node: ModelMenuNode): node is ModelMenuBranch => node.kind !== "model";

const stripPrefix = (value: string, prefix: string) =>
  value.startsWith(prefix) ? value.slice(prefix.length) : value;

const capitalize = (value: string) => `${value.charAt(0).toUpperCase()}${value.slice(1)}`;

const providerLabel = Match.type<ModelProvider>().pipe(
  Match.when("AnthropicClaudeCode", () => "Claude"),
  Match.when("OpenAICodex", () => "GPT"),
  Match.exhaustive,
);

const claudeFamilyLabel = (model: ModelDetails) =>
  pipe(
    model.displayName,
    Option.liftPredicate((name) => name.startsWith(CLAUDE_LABEL_PREFIX)),
    Option.flatMap((name) => Array.head(name.slice(CLAUDE_LABEL_PREFIX.length).split(" "))),
    Option.filter((word) => word.length > 0),
    Option.orElse(() =>
      pipe(
        CLAUDE_FAMILY_TOKENS,
        Array.findFirst((token) => model.id.includes(token)),
        Option.map(capitalize),
      ),
    ),
    Option.getOrElse(() => "Claude"),
  );

const gptFamilyLabel = (model: ModelDetails) =>
  pipe(
    [model.displayName, model.id],
    Array.filterMap((value) => Option.fromNullable(GPT_VERSION_PATTERN.exec(value)?.[1])),
    Array.head,
    Option.match({ onNone: () => "Codex", onSome: (version) => `GPT-${version}` }),
  );

const familyLabel = (model: ModelDetails) =>
  Match.value(model.provider).pipe(
    Match.when("AnthropicClaudeCode", () => claudeFamilyLabel(model)),
    Match.when("OpenAICodex", () => gptFamilyLabel(model)),
    Match.exhaustive,
  );

const leafLabel = (model: ModelDetails) =>
  Match.value(model.provider).pipe(
    Match.when("AnthropicClaudeCode", () => stripPrefix(model.displayName, CLAUDE_LABEL_PREFIX)),
    Match.when("OpenAICodex", () => model.displayName),
    Match.exhaustive,
  );

const claudeFamilyRank = (label: string) =>
  pipe(
    Array.findFirstIndex(CLAUDE_FAMILIES_BY_CAPABILITY, (family) => family === label),
    Option.getOrElse(() => CLAUDE_FAMILIES_BY_CAPABILITY.length),
  );

const gptFamilyRank = (label: string) =>
  pipe(
    Option.fromNullable(GPT_FAMILY_PATTERN.exec(label)?.[1]),
    Option.map((version) => -Number(version)),
    Option.getOrElse(() => Number.POSITIVE_INFINITY),
  );

const familyRank = (branch: ModelMenuFamilyBranch) =>
  Match.value(branch.provider).pipe(
    Match.when("AnthropicClaudeCode", () => claudeFamilyRank(branch.label)),
    Match.when("OpenAICodex", () => gptFamilyRank(branch.label)),
    Match.exhaustive,
  );

const byFamilyRank = Order.mapInput(Order.number, familyRank);

const newestFirst = Order.mapInput(
  Order.reverse(Order.string),
  (model: ModelDetails) => model.createdAt ?? "",
);

const leaf = (model: ModelDetails, label: string): ModelMenuLeaf => ({
  kind: "model",
  key: model.id,
  label,
  model,
});

const familyBranches = (models: readonly ModelDetails[]): readonly ModelMenuFamilyBranch[] =>
  pipe(
    models,
    Array.groupBy(familyLabel),
    Record.toEntries,
    Array.map(([label, members]) => ({
      kind: "family" as const,
      key: `family:${members[0].provider}:${label}`,
      label,
      provider: members[0].provider,
      children: pipe(
        Array.sort(members, newestFirst),
        Array.map((model) => leaf(model, leafLabel(model))),
      ),
    })),
    Array.sort(byFamilyRank),
  );

const providerBranches = (models: readonly ModelDetails[]): readonly ModelMenuBranch[] =>
  pipe(
    Array.dedupe(Array.map(models, (model) => model.provider)),
    Array.map((provider) => ({
      kind: "provider" as const,
      key: `provider:${provider}`,
      label: providerLabel(provider),
      provider,
      children: familyBranches(Array.filter(models, (model) => model.provider === provider)),
    })),
  );

const fixturesBranch = (models: readonly ModelDetails[]): ModelMenuBranch => ({
  kind: "fixtures",
  key: "fixtures",
  label: m.agents_model_menu_fixtures(),
  children: Array.map(models, (model) =>
    leaf(model, stripPrefix(model.displayName, FIXTURE_LABEL_PREFIX)),
  ),
});

const hoistSingleBranch = (nodes: readonly ModelMenuNode[]): readonly ModelMenuNode[] =>
  pipe(
    nodes,
    Option.liftPredicate((candidates) => candidates.length === 1),
    Option.flatMap(Array.head),
    Option.filter(isBranch),
    Option.match({ onNone: () => nodes, onSome: (only) => hoistSingleBranch(only.children) }),
  );

export const modelMenuTree = (models: readonly ModelDetails[]): readonly ModelMenuNode[] => {
  const [real, fixtures] = Array.partition(models, isFixtureModel);
  const providers = Array.dedupe(Array.map(real, (model) => model.provider));
  const realBranches = providers.length > 1 ? providerBranches(real) : familyBranches(real);
  const branches =
    fixtures.length === 0 ? realBranches : [...realBranches, fixturesBranch(fixtures)];

  return hoistSingleBranch(branches);
};

const containsModel = (node: ModelMenuNode, modelId: string): boolean =>
  node.kind === "model"
    ? node.model.id === modelId
    : Array.some(node.children, (child) => containsModel(child, modelId));

export const selectedBranchKeys = (
  tree: readonly ModelMenuNode[],
  modelId: string | undefined,
): readonly string[] =>
  modelId === undefined
    ? []
    : pipe(
        tree,
        Array.filter(isBranch),
        Array.filter((branch) => containsModel(branch, modelId)),
        Array.flatMap((branch) => [branch.key, ...selectedBranchKeys(branch.children, modelId)]),
      );

export const surfaceHasLeaves = (nodes: readonly ModelMenuNode[], inlineFamilies: boolean) =>
  Array.some(nodes, (node) => node.kind === "model" || (inlineFamilies && node.kind === "family"));

export const resolveSelectedModel = (
  models: readonly ModelDetails[],
  modelId: string | undefined,
) =>
  pipe(
    Option.fromNullable(modelId),
    Option.flatMap((id) =>
      pipe(
        Array.findFirst(models, (model) => model.id === id),
        Option.orElse(() => Array.findFirst(models, (model) => model.id.startsWith(`${id}-`))),
      ),
    ),
    Option.getOrUndefined,
  );

export const shortModelLabel = (model: ModelDetails) =>
  isFixtureModel(model) ? stripPrefix(model.displayName, FIXTURE_LABEL_PREFIX) : leafLabel(model);
