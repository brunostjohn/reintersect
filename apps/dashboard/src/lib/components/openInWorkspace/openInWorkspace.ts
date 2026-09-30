import type { QueryClient } from "@tanstack/svelte-query";
import { parsePermalinkPath } from "@reintersect/effect/schema";
import { Option, pipe } from "effect";
import { goto } from "$app/navigation";
import { auth } from "$lib/authClient";
import { activateWorkspace } from "./activateWorkspace";

export interface OpenInWorkspaceIntent {
  readonly organizationId: string;
  readonly targetPath: string;
}

export interface OpenInWorkspaceLocation {
  readonly workspaceId: string | undefined;
  readonly target: string | undefined;
  readonly search: string;
  readonly hash: string;
}

export const openInWorkspaceIntent = ({
  workspaceId,
  target,
  search,
  hash,
}: OpenInWorkspaceLocation) => {
  const path = `/${target ?? ""}`;

  return pipe(
    Option.fromNullable(workspaceId),
    Option.filter((organizationId) => organizationId.trim() !== ""),
    Option.filter(() => parsePermalinkPath(path) !== undefined),
    Option.map((organizationId) => ({ organizationId, targetPath: `${path}${search}${hash}` })),
  );
};

const listWorkspaceIds = async () => {
  const { data, error } = await auth.organization.list();

  if (error) throw new Error("Couldn't list the signed-in user's workspaces", { cause: error });

  return data.map(({ id }) => id);
};

export interface OpenInWorkspaceOptions {
  readonly currentOrganizationId: string;
  readonly intent: OpenInWorkspaceIntent;
  readonly queryClient: QueryClient;
}

export const openInWorkspace = async ({
  currentOrganizationId,
  intent,
  queryClient,
}: OpenInWorkspaceOptions) => {
  if (intent.organizationId !== currentOrganizationId) {
    const workspaceIds = await listWorkspaceIds();

    if (!workspaceIds.includes(intent.organizationId)) return "notMember" as const;

    await activateWorkspace({
      currentOrganizationId,
      organizationId: intent.organizationId,
      queryClient,
    });
  }

  await goto(intent.targetPath, { replaceState: true });

  return "opened" as const;
};
