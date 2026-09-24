import type { Prisma } from "@reintersect/database";
import type { WorkspaceSpecificsWithoutDBKeys } from "#types/workspaceIntegrations";
import { IntegrationProvider } from "@reintersect/database";
import { Match } from "effect";

type ProviderSpecifics = {
  [P in IntegrationProvider]: {
    readonly provider: P;
    readonly specifics: WorkspaceSpecificsWithoutDBKeys<P>;
  };
}[IntegrationProvider];

type ProviderSpecificsPatch = {
  [P in IntegrationProvider]: {
    readonly provider: P;
    readonly patch: Partial<WorkspaceSpecificsWithoutDBKeys<P>>;
  };
}[IntegrationProvider];

type SpecificsRelationKey =
  | "githubProviderSpecifics"
  | "linearProviderSpecifics"
  | "granolaProviderSpecifics";

type NestedUpsert<P extends IntegrationProvider> = {
  readonly upsert: {
    readonly create: WorkspaceSpecificsWithoutDBKeys<P>;
    readonly update: WorkspaceSpecificsWithoutDBKeys<P>;
  };
};

type NestedCreate<P extends IntegrationProvider> = {
  readonly create: WorkspaceSpecificsWithoutDBKeys<P>;
};

type NestedPatch<P extends IntegrationProvider> = {
  readonly update: Partial<WorkspaceSpecificsWithoutDBKeys<P>>;
};

type SpecificsUpdate =
  | { readonly githubProviderSpecifics: NestedUpsert<"Github"> }
  | { readonly linearProviderSpecifics: NestedUpsert<"Linear"> }
  | { readonly granolaProviderSpecifics: NestedUpsert<"Granola"> };

type SpecificsCreate =
  | { readonly githubProviderSpecifics: NestedCreate<"Github"> }
  | { readonly linearProviderSpecifics: NestedCreate<"Linear"> }
  | { readonly granolaProviderSpecifics: NestedCreate<"Granola"> };

type SpecificsPatch =
  | { readonly githubProviderSpecifics: NestedPatch<"Github"> }
  | { readonly linearProviderSpecifics: NestedPatch<"Linear"> }
  | { readonly granolaProviderSpecifics: NestedPatch<"Granola"> };

const upsertWriter = Match.type<ProviderSpecifics>().pipe(
  Match.withReturnType<SpecificsUpdate>(),
  Match.discriminator("provider")(IntegrationProvider.Github, ({ specifics }) => ({
    githubProviderSpecifics: { upsert: { create: specifics, update: specifics } },
  })),
  Match.discriminator("provider")(IntegrationProvider.Linear, ({ specifics }) => ({
    linearProviderSpecifics: { upsert: { create: specifics, update: specifics } },
  })),
  Match.discriminator("provider")(IntegrationProvider.Granola, ({ specifics }) => ({
    granolaProviderSpecifics: { upsert: { create: specifics, update: specifics } },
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
  Match.discriminator("provider")(IntegrationProvider.Granola, ({ specifics }) => ({
    granolaProviderSpecifics: { create: specifics },
  })),
  Match.exhaustive,
);

const patchWriter = Match.type<ProviderSpecificsPatch>().pipe(
  Match.withReturnType<SpecificsPatch>(),
  Match.discriminator("provider")(IntegrationProvider.Github, ({ patch }) => ({
    githubProviderSpecifics: { update: patch },
  })),
  Match.discriminator("provider")(IntegrationProvider.Linear, ({ patch }) => ({
    linearProviderSpecifics: { update: patch },
  })),
  Match.discriminator("provider")(IntegrationProvider.Granola, ({ patch }) => ({
    granolaProviderSpecifics: { update: patch },
  })),
  Match.exhaustive,
);

export const workspaceSpecificsUpsert = <P extends IntegrationProvider>(
  provider: P,
  specifics: WorkspaceSpecificsWithoutDBKeys<P>,
): Pick<Prisma.WorkspaceIntegrationUpdateInput, SpecificsRelationKey> =>
  upsertWriter({ provider, specifics } as ProviderSpecifics);

export const workspaceSpecificsCreate = <P extends IntegrationProvider>(
  provider: P,
  specifics: WorkspaceSpecificsWithoutDBKeys<P>,
): Pick<Prisma.WorkspaceIntegrationUncheckedCreateInput, SpecificsRelationKey> =>
  createWriter({ provider, specifics } as ProviderSpecifics);

export const workspaceSpecificsPatch = <P extends IntegrationProvider>(
  provider: P,
  patch: Partial<WorkspaceSpecificsWithoutDBKeys<P>>,
): Pick<Prisma.WorkspaceIntegrationUpdateInput, SpecificsRelationKey> =>
  patchWriter({ provider, patch } as ProviderSpecificsPatch);
