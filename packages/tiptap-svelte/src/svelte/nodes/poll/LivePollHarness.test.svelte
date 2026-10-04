<script lang="ts">
  import type { ComponentProps } from "svelte";
  import type { PollData, PollDataAdapter } from "./types";
  import { untrack } from "svelte";
  import { provideContentMutations } from "#svelte/adapters/contentMutations.ts";
  import { setPollActionsAdapter } from "./dataAdapter";
  import LivePoll from "./LivePoll.svelte";

  interface Props extends Omit<ComponentProps<typeof LivePoll>, "data"> {
    poll: PollData | undefined;
    pending?: boolean;
    actions?: boolean;
    mutations?: boolean;
  }

  const { poll, pending = false, actions = true, mutations = true, ...props }: Props = $props();

  let currentPending = $state(untrack(() => pending));
  let active = $state(true);

  const data: PollDataAdapter = {
    selfMemberId: "author",
    usePoll: () => ({
      get current() {
        return poll;
      },
      get status() {
        return poll === undefined ? "loading" : "complete";
      },
      stale: false,
      error: undefined,
      details: { source: "static" },
    }),
  };

  provideContentMutations(() => mutations);
  if (untrack(() => actions)) {
    setPollActionsAdapter({
      usePollActions: () => ({
        get pending() {
          return currentPending;
        },
        respond: () => undefined,
        setDeadline: () => undefined,
        close: () => undefined,
        reopen: () => undefined,
      }),
    });
  }

  export const setActive = (value: boolean) => {
    active = value;
  };
  export const setPending = (value: boolean) => {
    currentPending = value;
  };
</script>

{#if active}
  <LivePoll {data} {...props} />
{/if}
