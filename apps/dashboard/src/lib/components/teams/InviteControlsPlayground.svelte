<script lang="ts">
  import type { TeamNotificationMode } from "@reintersect/zero/mutations";
  import type { ZeroMutationErrorReporter } from "@reintersect/zero-svelte";
  import { DropdownContextMenu, setIsPhoneContext } from "@reintersect/ui";
  import { QueryClient, QueryClientProvider } from "@tanstack/svelte-query";
  import { setContext } from "svelte";
  import { AUTH_CTX_KEY } from "$lib/components/authGuard/context";
  import { ZERO_CONTEXT_KEY } from "$lib/components/zero";
  import CircleActions from "./CircleActions.svelte";
  import InviteTrigger from "./InviteTrigger.svelte";

  interface Props {
    state?: "populated" | "loading" | "error" | "empty";
    menu?: boolean;
    role?: "owner" | "member";
  }

  const { state: fixtureState = "populated", menu = false, role = "owner" }: Props = $props();

  const queryClient = new QueryClient();

  const session = { memberId: "member-story", orgId: "org-story", userId: "user-story" };
  const circle = { id: "circle-story", slug: "design", visibility: "private" };
  const membership = $derived({ teamId: circle.id, role });
  let favourited = $state(false);
  let notificationMode = $state<TeamNotificationMode>("all");
  const details = $derived({ type: fixtureState === "loading" ? "unknown" : "complete" });
  const circleMute = {
    isReady: true,
    isMuted: false,
    isPending: false,
    mutedAt: null,
    mutedUntil: null,
    setMute: () => Promise.resolve(true),
  };

  setIsPhoneContext();
  setContext(AUTH_CTX_KEY, session);
  setContext<ZeroMutationErrorReporter>(Symbol.for("zero-mutation-reporter"), () => undefined);
  setContext(ZERO_CONTEXT_KEY, {
    clientID: "storybook",
    context: session,
    current: {
      preload: () => ({ complete: Promise.resolve(), cleanup: () => undefined }),
    },
    mutateRaw: (request: {
      mutator: { mutatorName: string };
      args: { notificationMode?: TeamNotificationMode };
    }) => {
      switch (request.mutator.mutatorName) {
        case "favourite.add":
          favourited = true;
          break;
        case "favourite.remove":
          favourited = false;
          break;
        case "teamMember.setNotificationMode": {
          const { notificationMode: updatedMode } = request.args;
          if (updatedMode) notificationMode = updatedMode;
          break;
        }
        default:
          throw new Error(`Unsupported story mutation: ${request.mutator.mutatorName}`);
      }

      return {
        client: Promise.resolve({ type: "success" }),
        server: Promise.resolve({ type: "success" }),
      };
    },
    destroyView: () => undefined,
    // biome-ignore lint/complexity/useMaxParams: matches the Zero materialize boundary
    materialize: (
      _query: unknown,
      _refetch: () => void,
      _options: unknown,
      _args: unknown,
      queryName: string,
    ) => ({
      get current() {
        if (fixtureState !== "populated") return undefined;
        if (queryName === "circles.thisCircle") return circle;
        if (queryName === "circles.meMember") return membership;
        if (queryName === "favourites.mine" && favourited) {
          return [{ id: "favorite-story", teamId: circle.id, team: { teamMembers: [membership] } }];
        }
        return [];
      },
      get details() {
        if (fixtureState === "error") return { type: "error", error: { message: "Unavailable" } };
        return details;
      },
      destroy: () => undefined,
      updateTTL: () => undefined,
    }),
  });
</script>

<QueryClientProvider client={queryClient}>
  <div class="min-h-72 bg-background p-6 text-foreground">
    {#if menu}
      <DropdownContextMenu.Root dropdownOpen>
        <DropdownContextMenu.Area>
          <DropdownContextMenu.Button>Circle actions</DropdownContextMenu.Button>
        </DropdownContextMenu.Area>
        <DropdownContextMenu.Content mobileAccessibleLabel="Circle actions">
          <CircleActions
            slug={circle.slug}
            {circleMute}
            {notificationMode}
            onLeaveRequest={() => undefined}
          />
        </DropdownContextMenu.Content>
      </DropdownContextMenu.Root>
    {:else}
      <InviteTrigger slug={circle.slug} disabled={fixtureState !== "populated"} />
    {/if}
  </div>
</QueryClientProvider>
