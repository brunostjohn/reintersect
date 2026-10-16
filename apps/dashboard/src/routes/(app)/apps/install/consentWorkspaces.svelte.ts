import type { ConsentWorkspace } from "./types";
import { m } from "@reintersect/copy/messages";
import { queries } from "@reintersect/zero";
import { captureException } from "@sentry/sveltekit";
import { createMutation, useQueryClient } from "@tanstack/svelte-query";
import { Array, Option } from "effect";
import { toast } from "svelte-sonner";
import { useAuthContext } from "$lib/components/authGuard/context";
import { activateWorkspace } from "$lib/components/openInWorkspace/activateWorkspace";
import { useZeroQuery } from "$lib/components/zero";

export class ConsentWorkspaces {
  readonly #auth;
  readonly #orgs;
  readonly #switch;

  readonly #workspaces = $derived.by(() =>
    Array.map(
      this.#orgs.current ?? [],
      ({ id, name, logo, imageTransformedAt }): ConsentWorkspace => ({
        id,
        name,
        logo: logo ?? null,
        imageTransformedAt: imageTransformedAt ?? null,
      }),
    ),
  );

  readonly #current = $derived(
    Option.getOrUndefined(Array.findFirst(this.#workspaces, ({ id }) => id === this.#auth.orgId)),
  );

  constructor() {
    const auth = useAuthContext();
    const queryClient = useQueryClient();

    this.#auth = auth;
    this.#orgs = useZeroQuery(() => queries.orgs.myOrgs());
    this.#switch = createMutation(() => ({
      mutationKey: ["appInstallWorkspaceSwitch"],
      mutationFn: (organizationId: string) =>
        activateWorkspace({ currentOrganizationId: auth.orgId, organizationId, queryClient }),
      onError: (error: Error) => {
        captureException(error);
        toast.error(m.apps_install_workspace_switch_failed());
      },
    }));
  }

  get workspaces() {
    return this.#workspaces;
  }

  get current() {
    return this.#current;
  }

  get switching() {
    return this.#switch.isPending;
  }

  readonly switchTo = (organizationId: string) => {
    this.#switch.mutate(organizationId);
  };
}
