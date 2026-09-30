import type { QueryClient } from "@tanstack/svelte-query";
import { auth } from "$lib/authClient";

export interface ActivateWorkspaceOptions {
  readonly currentOrganizationId: string;
  readonly organizationId: string;
  readonly queryClient: QueryClient;
}

export const activateWorkspace = async ({
  currentOrganizationId,
  organizationId,
  queryClient,
}: ActivateWorkspaceOptions) => {
  if (organizationId === currentOrganizationId) return;

  await auth.organization.setActive({ organizationId, fetchOptions: { throw: true } });
  await queryClient.refetchQueries({ queryKey: ["authContext"] });
};
