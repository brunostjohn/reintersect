import type { AppPublishRequestViewSchema } from "@reintersect/backend/client";
import { m } from "@reintersect/copy/messages";

export type PublishRequest = typeof AppPublishRequestViewSchema.Type;

const isEmptyAccess = (access: PublishRequest["added"]) =>
  access.mcpUrl === null &&
  [
    access.scopes,
    access.events,
    access.egressHosts,
    access.domains,
    access.blocks,
    access.actions,
    access.references,
    access.messageActions,
  ].every((items) => items.length === 0);

export const publishesInPlace = ({
  installConfig,
  missingEnv,
  workspaceInstall,
  added,
}: PublishRequest) =>
  installConfig === null &&
  missingEnv.length === 0 &&
  workspaceInstall !== "suspended" &&
  isEmptyAccess(added);

export const publishHandledLine = (request: PublishRequest) => {
  if (request.status === "approved") {
    return m.apps_install_publish_approved_title({ app: request.app.name });
  }
  if (request.status === "declined") {
    return m.apps_install_publish_declined_title({ app: request.app.name });
  }
  if (request.status === "superseded") return m.apps_install_publish_superseded_title();

  return request.canDecide ? null : m.activity_publish_waiting();
};

const ACCESS_PARTS = [
  ["scopes", m.activity_publish_part_scopes],
  ["egressHosts", m.activity_publish_part_hosts],
  ["events", m.activity_publish_part_events],
  ["actions", m.activity_publish_part_actions],
  ["blocks", m.activity_publish_part_blocks],
  ["domains", m.activity_publish_part_domains],
] as const;

export const publishAccessLine = (request: PublishRequest) => {
  const first = request.published === null;
  const shown = first ? request.access : request.added;
  const parts = ACCESS_PARTS.filter(([key]) => shown[key].length > 0)
    .map(([key, label]) => label({ count: shown[key].length }))
    .join(" · ");

  if (parts === "") return m.activity_publish_nothing_new();

  return first ? m.activity_publish_asks({ parts }) : m.activity_publish_adds({ parts });
};
