<script lang="ts">
  import type { InviteCodeInvalidError } from "@reintersect/backend/client";
  import type { Snippet } from "svelte";
  import { QueryClient, QueryClientProvider } from "@tanstack/svelte-query";
  import { Match } from "effect";
  import { spyOn } from "storybook/test";
  import { onDestroy, onMount } from "svelte";
  import { Toaster } from "svelte-sonner";

  type CreateResponse = "pending" | "access_required" | InviteCodeInvalidError["reason"];

  interface Props {
    children: Snippet;
    workspaceAccess: boolean;
    response?: CreateResponse;
  }

  const { children, workspaceAccess, response = "pending" }: Props = $props();

  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false, staleTime: Infinity } },
  });
  // svelte-ignore state_referenced_locally: a story renders one fixed access state
  queryClient.setQueryData(["authContext"], {
    _tag: "Partial",
    domainJoinOffer: null,
    dismissedDomainJoinOffer: null,
    usesPublicEmailDomain: false,
    hasOrganizations: false,
    workspaceAccess,
    session: { userId: "user_maya", activeOrganizationId: null },
    user: { id: "user_maya", email: "maya@acme.com", firstName: "Maya", lastName: "Chen" },
  });

  onDestroy(() => queryClient.clear());

  onMount(() => {
    const originalFetch = globalThis.fetch;
    const fetchMock = spyOn(globalThis, "fetch").mockImplementation((input, init) => {
      const request = new Request(input, init);
      const createsWorkspace =
        request.method === "POST" && new URL(request.url).pathname.endsWith("/workspace");

      if (!createsWorkspace) return originalFetch(input, init);

      return Match.value(response).pipe(
        Match.when("pending", () => new Promise<Response>(() => {})),
        Match.when("access_required", () =>
          Promise.resolve(Response.json({ _tag: "WorkspaceAccessRequiredError" }, { status: 403 })),
        ),
        Match.orElse((reason) =>
          Promise.resolve(
            Response.json({ _tag: "InviteCodeInvalidError", reason }, { status: 400 }),
          ),
        ),
      );
    });

    return () => fetchMock.mockRestore();
  });
</script>

<div class="flex h-svh shrink-0 flex-col overflow-y-auto bg-background px-6 py-10 text-foreground">
  <div class="mx-auto my-auto w-full max-w-sm shrink-0">
    <QueryClientProvider client={queryClient}> {@render children()} </QueryClientProvider>
  </div>
</div>

<Toaster />
