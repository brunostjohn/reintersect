import type { ReintersectAppManifest } from "@reintersect/api/apps";
import type { AppConsentAccessSchema } from "./schemas";
import type { LinkedApp } from "./types";
import { REINTERSECT_APP_MESSAGE_ACTION_CONTEXTS } from "@reintersect/api/apps";
import { PrismaService } from "@reintersect/database";
import { Array, Effect, HashSet, String } from "effect";
import { dbFailure } from "#apps/registry/access";
import { DISTRIBUTION_TO_WIRE, HOSTING_TO_WIRE } from "#apps/registry/dto";

type ConsentAccess = typeof AppConsentAccessSchema.Type;

type ConsentAction = ConsentAccess["actions"][number];

type ConsentMessageAction = ConsentAccess["messageActions"][number];

interface ConsentAccessOptions {
  readonly manifest: ReintersectAppManifest;
  readonly verifiedDomains: HashSet.HashSet<string>;
}

const ACTION_NAME_SEPARATORS = /[._-]+/u;

const actionKey = ({ blockType, name }: ConsentAction) => `${blockType}/${name}`;

const actionTitleOf = (name: string) => {
  const words = Array.filter(String.split(name, ACTION_NAME_SEPARATORS), String.isNonEmpty);

  return Array.isNonEmptyReadonlyArray(words) ? String.capitalize(Array.join(words, " ")) : name;
};

const widensAction = (granted: ReadonlyArray<ConsentAction>) => (action: ConsentAction) =>
  !Array.some(
    granted,
    (previous) =>
      actionKey(previous) === actionKey(action) &&
      (!previous.readOnly || action.readOnly) &&
      (previous.destructive || !action.destructive),
  );

const contextReach = (context: ConsentMessageAction["context"]) =>
  REINTERSECT_APP_MESSAGE_ACTION_CONTEXTS.indexOf(context);

const widensMessageAction =
  (granted: ReadonlyArray<ConsentMessageAction>) => (action: ConsentMessageAction) =>
    !Array.some(
      granted,
      (previous) =>
        previous.id === action.id && contextReach(previous.context) >= contextReach(action.context),
    );

export const loadVerifiedDomains = Effect.fn("apps.install.loadVerifiedDomains")(function* (
  appId: string,
) {
  const db = yield* PrismaService;

  const domains = yield* db.appDomain
    .findMany({ where: { appId, verifiedAt: { not: null } }, select: { domain: true } })
    .pipe(Effect.mapError(dbFailure("Failed to load the app domains")));

  return HashSet.fromIterable(Array.map(domains, ({ domain }) => domain));
});

export const consentAppOf = (app: LinkedApp, organizationId: string) => ({
  id: app.id,
  slug: app.slug,
  name: app.name,
  description: app.description,
  iconAssetId: app.iconAssetId,
  hosting: HOSTING_TO_WIRE[app.hosting],
  distribution: DISTRIBUTION_TO_WIRE[app.distribution],
  publisherName: app.organization.name,
  sameWorkspace: app.organizationId === organizationId,
});

export const consentAccessOf = ({ manifest, verifiedDomains }: ConsentAccessOptions) => ({
  scopes: manifest.scopes,
  events: manifest.events,
  egressHosts: manifest.egressHosts,
  domains: Array.map(manifest.domains, (domain) => ({
    domain,
    verified: HashSet.has(verifiedDomains, domain),
  })),
  mcpUrl: manifest.mcp?.url ?? null,
  blocks: Array.map(manifest.blocks, ({ type, title, insertable }) => ({
    type,
    title,
    insertable,
  })),
  actions: Array.flatMap(manifest.blocks, (block) =>
    Array.map(block.actions, ({ name, description, hints, agent }) => ({
      blockType: block.type,
      name,
      title: actionTitleOf(name),
      description: description ?? null,
      readOnly: hints.readOnly,
      destructive: hints.destructive,
      agent,
    })),
  ),
  references: Array.map(manifest.references, ({ kind, title }) => ({ kind, title })),
  messageActions: Array.map(manifest.messageActions, ({ id, label, context }) => ({
    id,
    label,
    context: context ?? "message",
  })),
});

export const addedConsentAccess = (granted: ConsentAccess, requested: ConsentAccess) => ({
  scopes: Array.difference(requested.scopes, granted.scopes),
  events: Array.difference(requested.events, granted.events),
  egressHosts: Array.difference(requested.egressHosts, granted.egressHosts),
  domains: Array.filter(
    requested.domains,
    ({ domain }) => !Array.some(granted.domains, (previous) => previous.domain === domain),
  ),
  mcpUrl: requested.mcpUrl === granted.mcpUrl ? null : requested.mcpUrl,
  blocks: Array.filter(
    requested.blocks,
    ({ type }) => !Array.some(granted.blocks, (previous) => previous.type === type),
  ),
  actions: Array.filter(requested.actions, widensAction(granted.actions)),
  references: Array.filter(
    requested.references,
    ({ kind }) => !Array.some(granted.references, (previous) => previous.kind === kind),
  ),
  messageActions: Array.filter(
    requested.messageActions,
    widensMessageAction(granted.messageActions),
  ),
});
