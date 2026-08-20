import type { Prisma } from "@reintersect/database";
import type { SpecificsWithoutDBAKeys } from "#types/modelAuth";
import { ModelProvider } from "@reintersect/database";
import { Match } from "effect";

type ProviderSpecifics = {
  [MP in ModelProvider]: {
    readonly provider: MP;
    readonly specifics: SpecificsWithoutDBAKeys<MP>;
  };
}[ModelProvider];

type SpecificsRelationKey = "codexProviderSpecifics" | "anthropicClaudeCodeProviderSpecifics";

type NestedUpsert<MP extends ModelProvider> = {
  readonly upsert: {
    readonly create: SpecificsWithoutDBAKeys<MP>;
    readonly update: SpecificsWithoutDBAKeys<MP>;
  };
};

type NestedCreate<MP extends ModelProvider> = {
  readonly create: SpecificsWithoutDBAKeys<MP>;
};

type SpecificsUpdate =
  | { readonly codexProviderSpecifics: NestedUpsert<"OpenAICodex"> }
  | { readonly anthropicClaudeCodeProviderSpecifics: NestedUpsert<"AnthropicClaudeCode"> };

type SpecificsCreate =
  | { readonly codexProviderSpecifics: NestedCreate<"OpenAICodex"> }
  | { readonly anthropicClaudeCodeProviderSpecifics: NestedCreate<"AnthropicClaudeCode"> };

const upsertWriter = Match.type<ProviderSpecifics>().pipe(
  Match.withReturnType<SpecificsUpdate>(),
  Match.discriminator("provider")(ModelProvider.OpenAICodex, ({ specifics }) => ({
    codexProviderSpecifics: { upsert: { create: specifics, update: specifics } },
  })),
  Match.discriminator("provider")(ModelProvider.AnthropicClaudeCode, ({ specifics }) => ({
    anthropicClaudeCodeProviderSpecifics: { upsert: { create: specifics, update: specifics } },
  })),
  Match.exhaustive,
);

const createWriter = Match.type<ProviderSpecifics>().pipe(
  Match.withReturnType<SpecificsCreate>(),
  Match.discriminator("provider")(ModelProvider.OpenAICodex, ({ specifics }) => ({
    codexProviderSpecifics: { create: specifics },
  })),
  Match.discriminator("provider")(ModelProvider.AnthropicClaudeCode, ({ specifics }) => ({
    anthropicClaudeCodeProviderSpecifics: { create: specifics },
  })),
  Match.exhaustive,
);

export const specificsUpsert = <MP extends ModelProvider>(
  provider: MP,
  specifics: SpecificsWithoutDBAKeys<MP>,
): Pick<Prisma.ThirdPartyModelAuthUpdateInput, SpecificsRelationKey> =>
  upsertWriter({ provider, specifics } as ProviderSpecifics);

export const specificsCreate = <MP extends ModelProvider>(
  provider: MP,
  specifics: SpecificsWithoutDBAKeys<MP>,
): Pick<Prisma.ThirdPartyModelAuthUncheckedCreateInput, SpecificsRelationKey> =>
  createWriter({ provider, specifics } as ProviderSpecifics);
