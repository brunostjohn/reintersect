import type { Editor } from "@tiptap/core";
import type { SlashMenuItem } from "#svelte/editor/suggestions/slashMenu/types.ts";
import type {
  IntegrationInsertTarget,
  IntegrationSlashAdapter,
  IntegrationSlashApp,
  IntegrationSlashBlock,
} from "./types.ts";
import Blocks from "@lucide/svelte/icons/blocks";
import Search from "@lucide/svelte/icons/search";
import { m } from "@reintersect/copy/messages";
import { INTEGRATION_BLOCK, makeIntegrationBlockNode } from "@reintersect/tiptap/isomorphic";
import { Array, Option, pipe } from "effect";
import { insertPendingIntegrationBlock } from "#svelte/nodes/integrationBlock/placeholder.ts";
import { insertWhenReady } from "./insert.ts";

interface IntegrationSlashItemsOptions {
  readonly adapter: IntegrationSlashAdapter | undefined;
  readonly editor: Editor;
  readonly target: IntegrationInsertTarget | undefined;
}

interface BlockItemOptions {
  readonly adapter: IntegrationSlashAdapter;
  readonly app: IntegrationSlashApp;
  readonly block: IntegrationSlashBlock;
  readonly target: IntegrationInsertTarget;
}

export const integrationAppDetail = (app: Pick<IntegrationSlashApp, "name" | "dev">) =>
  app.dev ? m.integration_blocks_slash_dev_detail({ app: app.name }) : app.name;

const searchableApps = (adapter: IntegrationSlashAdapter | undefined) =>
  pipe(
    adapter?.apps ?? [],
    Array.filter((app) => app.kinds.length > 0),
    Array.dedupeWith((first, second) => first.appId === second.appId),
  );

const blockItem = ({ adapter, app, block, target }: BlockItemOptions): SlashMenuItem => ({
  key: `integration:${app.installId}:${block.type}`,
  title: block.title,
  description: block.description ?? m.integration_blocks_slash_block_description({ app: app.name }),
  detail: integrationAppDetail(app),
  kind: "block",
  alias: [app.slug, app.name, block.type],
  icon: Blocks,
  iconUrl: app.iconUrl,
  iconSrcset: app.iconSrcset,
  command: ({ editor, range }) => {
    const insert = () => adapter.insertBlock({ app, block, target });

    void (block.needsInput
      ? insertWhenReady({
          editor,
          range,
          content: insert().then((attrs) =>
            attrs === undefined ? undefined : [makeIntegrationBlockNode(attrs)],
          ),
        })
      : insertPendingIntegrationBlock({
          editor,
          range,
          pending: { title: block.title, appName: app.name, iconUrl: app.iconUrl ?? null },
          insert,
        }));
  },
});

const searchItem = (app: IntegrationSlashApp): SlashMenuItem => ({
  key: `integration-search:${app.appId}`,
  title: m.integration_blocks_slash_search_title({ app: app.name }),
  description: m.integration_blocks_slash_search_description({ app: app.name }),
  kind: "reference",
  alias: [app.slug, app.name],
  icon: Search,
  iconUrl: app.iconUrl,
  iconSrcset: app.iconSrcset,
  command: ({ editor, range }) =>
    editor.chain().focus().insertContentAt(range, `/${app.slug} `).run(),
});

export const integrationSlashItems = ({
  adapter,
  editor,
  target,
}: IntegrationSlashItemsOptions) => {
  const hostsBlocks = editor.schema.nodes[INTEGRATION_BLOCK] !== undefined;

  if (adapter === undefined || (!hostsBlocks && target === undefined)) return [];

  const blockItems =
    !hostsBlocks || target === undefined
      ? []
      : Array.flatMap(adapter.apps, (app) =>
          Array.map(app.blocks, (block) => blockItem({ adapter, app, block, target })),
        );

  return [...blockItems, ...Array.map(searchableApps(adapter), searchItem)];
};

const slugQuery = (slug: string, query: string) =>
  Option.map(
    Option.fromNullable(new RegExp(`^${slug}(?: +(.*))?$`, "iu").exec(query)),
    (match) => match[1] ?? "",
  );

export const integrationSearchFor = (adapter: IntegrationSlashAdapter | undefined, query: string) =>
  Option.getOrUndefined(
    Array.findFirst(searchableApps(adapter), (app) =>
      Option.map(slugQuery(app.slug, query), (parsed) => ({ app, query: parsed })),
    ),
  );
