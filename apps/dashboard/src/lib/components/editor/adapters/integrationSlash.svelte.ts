import type { IntegrationSearchResult, IntegrationSlashApp } from "@reintersect/tiptap-svelte";
import type { CreateQueryOptions } from "@tanstack/svelte-query";
import type { IntegrationInstalledApps } from "./integrationApps.svelte";
import type { IntegrationBlockPreviews } from "./integrationBlockPreviews.svelte";
import type { IntegrationInsertRequest, IntegrationPropsPrimitive } from "./integrationInsert";
import type { IntegrationManifest } from "./integrationManifest";
import type { PropsForm } from "./integrationPropsForm";
import type { InstalledIntegrationApp } from "./types";
import { m } from "@reintersect/copy/messages";
import { setIntegrationSlashAdapter } from "@reintersect/tiptap-svelte";
import { Array, Effect, Either, Option, Record } from "effect";
import { getAllContexts } from "svelte";
import { toast } from "svelte-sonner";
import { useAuthContext } from "$lib/components/authGuard/context";
import { AppReferencesRPCClient, eq, ReintersectClientRuntime } from "$lib/effect";
import { insertIntegrationBlock } from "./integrationInsert";
import { openIntegrationPropsDialog } from "./integrationPropsDialog";
import { initialPropsValues, propsFormOf, propsFromValues } from "./integrationPropsForm";
import { resolveIntegrationPlacement } from "./integrationReferenceResolve";

const SEARCH_LIMIT = 20;
const SEARCH_STALE_MS = 30_000;
const SEARCH_GC_MS = 120_000;

interface SlashEntry {
  readonly app: IntegrationSlashApp;
  readonly forms: Readonly<Record<string, PropsForm>>;
}

interface ProvideIntegrationSlashOptions {
  readonly apps: IntegrationInstalledApps;
  readonly previews: IntegrationBlockPreviews;
}

const slashEntryOf = (
  installed: InstalledIntegrationApp,
  manifest: IntegrationManifest,
): SlashEntry => {
  const insertable = Array.filterMap(manifest.blocks, (block) =>
    Option.map(
      Option.liftPredicate(propsFormOf(block.props), (form) => block.insertable && form.supported),
      (form) => ({
        block: {
          type: block.type,
          title: block.title,
          description: block.description,
          needsInput: form.needsInput,
        },
        form,
      }),
    ),
  );

  return {
    app: {
      appId: installed.appId,
      installId: installed.installId,
      slug: installed.slug,
      name: installed.name,
      iconUrl: installed.iconUrl,
      iconSrcset: installed.iconSrcset,
      dev: installed.dev,
      blocks: Array.map(insertable, ({ block }) => block),
      kinds: Array.filterMap(manifest.references, (reference) =>
        reference.searchable
          ? Option.some({
              kind: reference.kind,
              title: reference.title,
              hasBlock: reference.hasBlock,
            })
          : Option.none(),
      ),
    },
    forms: Record.fromEntries(Array.map(insertable, ({ block, form }) => [block.type, form])),
  };
};

class IntegrationSlashCatalog {
  readonly #entries: ReadonlyArray<SlashEntry>;
  readonly #apps: ReadonlyArray<IntegrationSlashApp>;

  constructor(installed: IntegrationInstalledApps) {
    this.#entries = $derived(
      Array.filterMap(installed.invocableApps, (app) =>
        Option.map(app.manifest, (manifest) => slashEntryOf(app, manifest)),
      ),
    );
    this.#apps = $derived(Array.map(this.#entries, ({ app }) => app));
  }

  get apps() {
    return this.#apps;
  }

  formOf = (installId: string, blockType: string) =>
    Option.flatMap(
      Array.findFirst(this.#entries, ({ app }) => app.installId === installId),
      ({ forms }) => Record.get(forms, blockType),
    );
}

interface InsertNowOptions {
  readonly request: IntegrationInsertRequest;
  readonly props: Readonly<Record<string, IntegrationPropsPrimitive>>;
  readonly previews: IntegrationBlockPreviews;
}

const insertNow = (options: InsertNowOptions) =>
  ReintersectClientRuntime.runPromise(insertIntegrationBlock(options)).then((outcome) => {
    if (outcome._tag === "Inserted") return outcome.attrs;

    toast.error(outcome.message);

    return undefined;
  });

export const provideIntegrationSlash = ({ apps, previews }: ProvideIntegrationSlashOptions) => {
  const auth = useAuthContext();
  const contexts = getAllContexts();
  const catalog = new IntegrationSlashCatalog(apps);

  setIntegrationSlashAdapter({
    get apps() {
      return catalog.apps;
    },
    insertBlock: ({ app, block, target }) => {
      const request = {
        installId: app.installId,
        blockType: block.type,
        target,
        appName: app.name,
      };

      return Option.match(catalog.formOf(app.installId, block.type), {
        onNone: () => Promise.resolve(undefined),
        onSome: (form) =>
          form.needsInput
            ? openIntegrationPropsDialog({
                contexts,
                props: {
                  app,
                  blockTitle: block.title,
                  blockDescription: block.description,
                  form,
                  insert: (props) => insertIntegrationBlock({ request, props, previews }),
                },
              })
            : insertNow({
                request,
                previews,
                props: Either.getOrElse(
                  propsFromValues(form, initialPropsValues(form)),
                  () => ({}),
                ),
              }),
      });
    },
    searchQueryOptions: ({ appId, kind, query }) => {
      const options = eq.queryOptions({
        queryKey: ["integrationReferenceSearch", auth.orgId, appId, kind, query],
        queryFn: () =>
          Effect.gen(function* () {
            const client = yield* AppReferencesRPCClient;

            const { items } = yield* client.SearchIntegrationReferences({
              appId,
              kind,
              query,
              limit: SEARCH_LIMIT,
            });

            return items;
          }),
      });

      return {
        queryKey: options.queryKey,
        queryFn: options.queryFn,
        staleTime: SEARCH_STALE_MS,
        gcTime: SEARCH_GC_MS,
        retry: false,
        refetchOnWindowFocus: false,
      } satisfies CreateQueryOptions<ReadonlyArray<IntegrationSearchResult>, Error>;
    },
    resolveReference: ({ app, result, target }) =>
      ReintersectClientRuntime.runPromise(
        resolveIntegrationPlacement({ url: result.url, target, source: "search" }).pipe(
          Effect.map(Option.getOrUndefined),
          Effect.catchAll((error) =>
            Effect.logWarning("Resolving an integration reference failed", { error }).pipe(
              Effect.as(undefined),
            ),
          ),
        ),
      ).then((placement) => {
        if (placement === undefined) {
          toast.error(m.integration_blocks_reference_failed({ app: app.name }));
        }

        return placement;
      }),
  });
};
