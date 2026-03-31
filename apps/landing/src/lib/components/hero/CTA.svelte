<script lang="ts">
  import LoaderCircle from "@lucide/svelte/icons/loader-circle";
  import Mail from "@lucide/svelte/icons/mail";
  import SendHorizonal from "@lucide/svelte/icons/send-horizonal";
  import { Button } from "@reintersect/ui";
  import { fade } from "svelte/transition";

  let email = $state("");
  let isLoading = $state(false);
  let error = $state(false);
  let success = $state(false);

  const handleSubmit = async () => {
    isLoading = true;
    const data = JSON.stringify({ email });

    try {
      const response = await fetch("/addToWaitlist", {
        method: "POST",
        body: data,
      });

      if (!response.ok) {
        throw new Error("Failed to add to waitlist");
      }

      success = true;
      setTimeout(() => {
        success = false;
      }, 3000);
    } catch (e) {
      console.error(e);
      error = true;
      setTimeout(() => {
        error = false;
      }, 3000);
    } finally {
      isLoading = false;
    }
  };
</script>

<section class="py-16 md:py-32" id="waitlist">
  <div class="mx-auto max-w-5xl px-6">
    <div class="text-center">
      <h2 class="text-balance text-4xl font-semibold lg:text-5xl">Reintersect your business.</h2>
      <p class="mt-4">
        You will be able to use our platform very soon. Sign up to get notified when we launch.
      </p>

      <form action="" class="mx-auto mt-10 max-w-md lg:mt-12">
        <div
          class="relative grid grid-cols-[1fr_auto] items-center rounded-[calc(var(--radius)+0.75rem)] border bg-background pr-3 shadow shadow-zinc-950/5 has-[input:focus]:ring-2 has-[input:focus]:ring-muted"
        >
          <Mail class="text-caption pointer-events-none absolute inset-y-0 left-5 my-auto size-5" />

          <input
            placeholder="Your mail address"
            class="h-14 w-full bg-transparent pl-12 focus:outline-none"
            type="email"
            bind:value={email}
          >

          <div class="md:pr-1.5 lg:pr-0">
            <Button
              aria-label="submit"
              class="rounded-[var(--radius)]"
              onclick={handleSubmit}
              disabled={isLoading}
            >
              {#if isLoading}
                <LoaderCircle class="size-5 animate-spin" />
                <span class="hidden md:block">Loading...</span>
              {:else}
                <span class="hidden md:block">Get Started</span>
                <SendHorizonal class="relative mx-auto size-5 md:hidden" strokeWidth={2} />
              {/if}
            </Button>
          </div>
        </div>
        {#if error}
          <p class="text-caption mt-1 text-red-500" transition:fade>Failed to add to waitlist</p>
        {/if}
        {#if success}
          <p class="text-caption mt-1 text-green-500" transition:fade>Added to waitlist</p>
        {/if}
      </form>
    </div>
  </div>
</section>
