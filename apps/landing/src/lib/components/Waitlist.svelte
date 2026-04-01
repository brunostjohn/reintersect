<script lang="ts">
  import CheckCheck from "@lucide/svelte/icons/check-check";
  import LoaderCircle from "@lucide/svelte/icons/loader-circle";
  import { posthog } from "posthog-js";
  import { browser } from "$app/environment";
  import { TextMorph } from "$lib/components/typography";
  import { addToWaitlist as addToWaitlistRemote } from "$lib/remote/addToWaitlist.remote";
  import { getWaitlistCount } from "$lib/remote/getWaitlistCount.remote";

  const id = $props.id();

  const query = getWaitlistCount();
  const addToWaitlist = addToWaitlistRemote.for(id);

  addToWaitlist.result;

  let hasntSetYet = true;
  let hasSuccess = $state(false);
  let changeText = $state(false);
  let successTimeout = null as ReturnType<typeof setTimeout> | null;
  let changeTextTimeout = null as ReturnType<typeof setTimeout> | null;
  let awaitingSuccess = $state(false);
  let email = $state("");

  $effect(() => {
    if (addToWaitlist.result?.success && hasntSetYet) {
      hasntSetYet = false;
      hasSuccess = true;
      changeTextTimeout = setTimeout(() => {
        changeText = true;
        changeTextTimeout = null;
      }, 0);
      successTimeout = setTimeout(() => {
        hasSuccess = false;
        changeText = false;
        successTimeout = null;
        awaitingSuccess = false;
      }, 1500);

      return () => {
        if (changeTextTimeout) {
          clearTimeout(changeTextTimeout);
        }
        if (successTimeout) {
          clearTimeout(successTimeout);
        }
      };
    }
  });

  const text = $derived.by(() => {
    if (addToWaitlist.pending) return "Working on it...";
    if (changeText) return "Added to waitlist!";
    if (query.current)
      return `Join the ${query.current} ${query.current === 1 ? "person" : "people"} on the waitlist.`;
    return "Join the waitlist.";
  });
</script>

<div class="w-full">
  <form
    {...addToWaitlist}
    onsubmit={(e) => {
      hasntSetYet = true;
      awaitingSuccess = true;
      if (email) {
        posthog.identify(email);
        posthog.capture("waitlist_joined", { email });
      }
    }}
    class="flex w-full flex-col gap-3 sm:flex-row sm:items-center"
  >
    <input
      type="email"
      placeholder="you@company.com"
      name="email"
      class="flex-1 rounded-lg border border-neutral-300 bg-transparent px-4 py-2.5 text-sm outline-none placeholder:text-neutral-400 focus:border-neutral-500 dark:border-neutral-700
  dark:placeholder:text-neutral-500 dark:focus:border-neutral-400"
      disabled={!!addToWaitlist.pending}
      bind:value={email}
    >
    <button
      class="flex shrink-0 items-center justify-center rounded-lg px-5 py-2.5 text-center text-sm font-medium text-white dark:text-black"
      class:bg-green-500={changeText}
      class:bg-black={!changeText}
      class:dark:bg-white={!changeText}
      type="submit"
      disabled={!!addToWaitlist.pending}
    >
      {#if browser}
        <span class="flex items-center gap-2">
          {#if hasSuccess}
            <CheckCheck class="size-4" />
          {:else if !!addToWaitlist.pending}
            <LoaderCircle class="size-4 animate-spin" />
          {/if}
          <TextMorph {text} />
        </span>
      {:else}
        {text}
      {/if}
    </button>
  </form>
</div>
