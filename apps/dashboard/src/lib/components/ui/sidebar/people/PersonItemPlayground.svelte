<script lang="ts">
  import { Sidebar, setIsPhoneContext } from "@reintersect/ui";
  import { setContext } from "svelte";
  import { AUTH_CTX_KEY } from "$lib/components/authGuard/context";
  import { ZERO_CONTEXT_KEY } from "$lib/components/zero";
  import PersonItem from "./PersonItem.svelte";

  const SESSION = { memberId: "member-story", orgId: "organization-story", userId: "user-story" };
  const USER = {
    id: "user-teammate",
    firstName: "Alex",
    lastName: "Morgan",
    name: "Alex Morgan",
    image: null,
  };

  setContext(AUTH_CTX_KEY, SESSION);
  setIsPhoneContext();

  const materialize = () => ({
    current: undefined,
    details: { type: "complete" },
    destroy: () => undefined,
    updateTTL: () => undefined,
  });

  setContext(ZERO_CONTEXT_KEY, {
    clientID: "storybook",
    context: SESSION,
    current: {
      preload: () => ({ complete: Promise.resolve(), cleanup: () => undefined }),
    },
    mutate: () => ({
      client: Promise.resolve({ type: "success" }),
      server: Promise.resolve({ type: "success" }),
    }),
    destroyView: () => undefined,
    materialize,
  });
</script>

<div class="w-72 bg-background p-2 text-foreground">
  <Sidebar.Provider class="min-h-0">
    <Sidebar.Menu>
      <PersonItem
        id="member-teammate"
        user={USER as never}
        conversation={undefined}
        timeZone={null}
      />
    </Sidebar.Menu>
  </Sidebar.Provider>
</div>
