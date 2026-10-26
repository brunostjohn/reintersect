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
