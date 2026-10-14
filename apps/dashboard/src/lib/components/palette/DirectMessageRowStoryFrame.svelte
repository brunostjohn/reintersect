<script module lang="ts">
  export interface DirectMessageStoryPerson {
    readonly id: string;
    readonly user: {
      readonly firstName: string;
      readonly lastName: string;
      readonly image: null;
      readonly imageTransformedAt: null;
    };
  }
</script>

<script lang="ts">
  import type { Snippet } from "svelte";
  import { Command, Tooltip } from "@reintersect/ui";
  import { Array, Option, Schema } from "effect";
  import { setContext } from "svelte";
  import { COMPLETE, setStoryZero } from "$lib/components/agents/storyZero";
  import { AUTH_CTX_KEY } from "$lib/components/authGuard/context";
  import { setPresenceContext } from "$lib/presence";
  import { setIdleContext } from "$lib/stores/idle.svelte";

  interface Props {
    people: ReadonlyArray<DirectMessageStoryPerson>;
    children: Snippet;
  }

  const { people, children }: Props = $props();

  const SESSION = { memberId: "member-story", orgId: "organization-story", userId: "user-story" };

  const decodePersonArgs = Schema.decodeUnknownOption(Schema.Struct({ memberId: Schema.String }));

  const personFor = (args: unknown) =>
    Option.getOrUndefined(
      Option.flatMap(decodePersonArgs(args), ({ memberId }) =>
        Array.findFirst(people, ({ id }) => id === memberId),
      ),
    );

  setContext(AUTH_CTX_KEY, SESSION);
  setIdleContext();
  setPresenceContext({
    isOnline: (memberId) => memberId === people[0]?.id,
    presenceOf: (memberId) => (memberId === people[0]?.id ? "online" : "offline"),
  });
  setStoryZero((queryName, args) => ({
    current: queryName === "people.person" ? personFor(args) : undefined,
    details: COMPLETE,
  }));
</script>

<Tooltip.Provider>
  <div class="bg-background p-6 text-foreground">
    <Command.Root
      shouldFilter={false}
      class="w-[min(100%,42rem)] rounded-xl border border-card-foreground/15 bg-primary-foreground text-primary"
    >
      <Command.List class="max-h-none p-2">{@render children()}</Command.List>
    </Command.Root>
  </div>
</Tooltip.Provider>
