import type { AppAccessAction, AppAccessBlock, AppAccessListing } from "./types";
import { Array, Option, String } from "effect";

interface AgentToolGroupsOptions {
  readonly catalog: ReadonlyArray<AppAccessBlock>;
  readonly blocks: ReadonlyArray<AppAccessBlock>;
  readonly actions: ReadonlyArray<AppAccessAction>;
}

const inCatalogOrder = (catalog: ReadonlyArray<AppAccessBlock>, types: ReadonlyArray<string>) =>
  Array.dedupe([
    ...Array.filter(
      Array.map(catalog, ({ type }) => type),
      (type) => Array.contains(types, type),
    ),
    ...types,
  ]);

export const isAppAccessEmpty = (access: AppAccessListing) =>
  access.mcpUrl === null &&
  Array.every(
    [
      access.scopes,
      access.events,
      access.egressHosts,
      access.domains,
      access.blocks,
      access.actions,
      access.references,
      access.messageActions,
    ],
    Array.isEmptyReadonlyArray<unknown>,
  );

export const blockTitleOf = (blocks: ReadonlyArray<AppAccessBlock>, blockType: string) =>
  Option.match(
    Array.findFirst(blocks, ({ type }) => type === blockType),
    { onNone: () => blockType, onSome: ({ title }) => title },
  );

export const showsActionName = ({ name, title }: AppAccessAction) =>
  String.toLowerCase(name) !== String.toLowerCase(title);

export const blockActionGroupsOf = (
  catalog: ReadonlyArray<AppAccessBlock>,
  actions: ReadonlyArray<AppAccessAction>,
) =>
  Array.map(
    inCatalogOrder(
      catalog,
      Array.map(actions, ({ blockType }) => blockType),
    ),
    (type) => ({
      type,
      title: blockTitleOf(catalog, type),
      actions: Array.filter(actions, ({ blockType }) => blockType === type),
    }),
  );

export const agentToolGroupsOf = ({ catalog, blocks, actions }: AgentToolGroupsOptions) => {
  const insertable = Array.filter(blocks, (block) => block.insertable);
  const agentActions = Array.filter(actions, (action) => action.agent);

  return Array.map(
    inCatalogOrder(catalog, [
      ...Array.map(insertable, ({ type }) => type),
      ...Array.map(agentActions, ({ blockType }) => blockType),
    ]),
    (type) => ({
      type,
      title: blockTitleOf(catalog, type),
      insertable: Array.some(insertable, (block) => block.type === type),
      actions: Array.filter(agentActions, ({ blockType }) => blockType === type),
    }),
  );
};
