import type { Prisma } from "@reintersect/database";
import type {
  IntegrationSpecificsWithoutDBKeys,
  MemberIntegrationProvider,
} from "#types/integrations";
import { IntegrationProvider } from "@reintersect/database";
import { Match } from "effect";

type ProviderSpecifics = {
  [P in MemberIntegrationProvider]: {
    readonly provider: P;
    readonly specifics: IntegrationSpecificsWithoutDBKeys<P>;
  };
}[MemberIntegrationProvider];

type SpecificsRelationKey = "githubProviderSpecifics" | "linearProviderSpecifics";

type NestedUpsert<P extends MemberIntegrationProvider> = {
  readonly upsert: {
    readonly create: IntegrationSpecificsWithoutDBKeys<P>;
    readonly update: IntegrationSpecificsWithoutDBKeys<P>;
  };
};

type NestedCreate<P extends MemberIntegrationProvider> = {
  readonly create: IntegrationSpecificsWithoutDBKeys<P>;
};

type SpecificsUpdate =
  | { readonly githubProviderSpecifics: NestedUpsert<"Github"> }
  | { readonly linearProviderSpecifics: NestedUpsert<"Linear"> };

type SpecificsCreate =
  | { readonly githubProviderSpecifics: NestedCreate<"Github"> }
  | { readonly linearProviderSpecifics: NestedCreate<"Linear"> };

const upsertWriter = Match.type<ProviderSpecifics>().pipe(
  Match.withReturnType<SpecificsUpdate>(),
  Match.discriminator("provider")(IntegrationProvider.Github, ({ specifics }) => ({
    githubProviderSpecifics: { upsert: { create: specifics, update: specifics } },
  })),
  Match.discriminator("provider")(IntegrationProvider.Linear, ({ specifics }) => ({
    linearProviderSpecifics: { upsert: { create: specifics, update: specifics } },
  })),
  Match.exhaustive,
);

const createWriter = Match.type<ProviderSpecifics>().pipe(
  Match.withReturnType<SpecificsCreate>(),
  Match.discriminator("provider")(IntegrationProvider.Github, ({ specifics }) => ({
    githubProviderSpecifics: { create: specifics },
  })),
  Match.discriminator("provider")(IntegrationProvider.Linear, ({ specifics }) => ({
    linearProviderSpecifics: { create: specifics },
  })),
  Match.exhaustive,
);

export const specificsUpsert = <P extends MemberIntegrationProvider>(
  provider: P,
  specifics: IntegrationSpecificsWithoutDBKeys<P>,
): Pick<Prisma.IntegrationConnectionUpdateInput, SpecificsRelationKey> =>
  upsertWriter({ provider, specifics } as ProviderSpecifics);

export const specificsCreate = <P extends MemberIntegrationProvider>(
  provider: P,
  specifics: IntegrationSpecificsWithoutDBKeys<P>,
): Pick<Prisma.IntegrationConnectionUncheckedCreateInput, SpecificsRelationKey> =>
  createWriter({ provider, specifics } as ProviderSpecifics);
