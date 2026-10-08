import type { ModelDetails } from "@reintersect/effect/schema";
import type {
  ModelMenuBranch,
  ModelMenuFamilyBranch,
  ModelMenuLeaf,
  ModelMenuNode,
  ModelProvider,
} from "@/components/models/types";
import { m } from "@reintersect/copy/messages";
import { Array, Match, Option, Order, pipe, Record } from "effect";

const FIXTURE_MODEL_PREFIX = "fixture:";
const CLAUDE_LABEL_PREFIX = "Claude ";
const FIXTURE_LABEL_PREFIX = "Fixture: ";
const CLAUDE_FAMILIES_BY_CAPABILITY = ["Fable", "Opus", "Sonnet", "Haiku"];
const CLAUDE_FAMILY_TOKENS = ["fable", "opus", "sonnet", "haiku"];
const GPT_VERSION_PATTERN = /^gpt-(\d+(?:\.\d+)?)/i;
const GPT_FAMILY_PATTERN = /^GPT-(\d+(?:\.\d+)?)$/;

const isFixtureModel = (model: Pick<ModelDetails, "id">) =>
  model.id.startsWith(FIXTURE_MODEL_PREFIX);

export const isBranch = (node: ModelMenuNode): node is ModelMenuBranch => node.kind !== "model";

const stripPrefix = (value: string, prefix: string) =>
  value.startsWith(prefix) ? value.slice(prefix.length) : value;

const capitalize = (value: string) => `${value.charAt(0).toUpperCase()}${value.slice(1)}`;

export const modelProviderLabel = Match.type<ModelProvider>().pipe(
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

export const modelLeafLabel = (model: Pick<ModelDetails, "displayName" | "id" | "provider">) =>
  isFixtureModel(model)
    ? stripPrefix(model.displayName, FIXTURE_LABEL_PREFIX)
    : Match.value(model.provider).pipe(
        Match.when("AnthropicClaudeCode", () =>
          stripPrefix(model.displayName, CLAUDE_LABEL_PREFIX),
        ),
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

const leaf = (model: ModelDetails): ModelMenuLeaf => ({
  kind: "model",
  key: `${model.provider}:${model.id}`,
  label: modelLeafLabel(model),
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
      children: Array.map(Array.sort(members, newestFirst), leaf),
    })),
    Array.sort(byFamilyRank),
  );

const providerBranches = (models: readonly ModelDetails[]): readonly ModelMenuBranch[] =>
  pipe(
    Array.dedupe(Array.map(models, (model) => model.provider)),
    Array.map((provider) => ({
      kind: "provider" as const,
      key: `provider:${provider}`,
      label: modelProviderLabel(provider),
      provider,
      children: familyBranches(Array.filter(models, (model) => model.provider === provider)),
    })),
  );

const fixturesBranch = (models: readonly ModelDetails[]): ModelMenuBranch => ({
  kind: "fixtures",
  key: "fixtures",
  label: m.agents_model_menu_fixtures(),
  children: Array.map(models, leaf),
});

export const modelMenuTree = (models: readonly ModelDetails[]): readonly ModelMenuNode[] => {
  const [real, fixtures] = Array.partition(models, isFixtureModel);
  const branches = providerBranches(real);

  return fixtures.length === 0 ? branches : [...branches, fixturesBranch(fixtures)];
};

const containsModel = (node: ModelMenuNode, key: string): boolean =>
  node.kind === "model"
    ? node.key === key
    : Array.some(node.children, (child) => containsModel(child, key));

export const branchHoldsModel = (branch: ModelMenuBranch, model: ModelDetails | undefined) =>
  model !== undefined && containsModel(branch, `${model.provider}:${model.id}`);

export const resolveSelectedModel = (
  models: readonly ModelDetails[],
  modelId: string | null | undefined,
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
