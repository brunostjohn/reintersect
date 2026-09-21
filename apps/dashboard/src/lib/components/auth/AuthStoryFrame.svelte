<script lang="ts">
  import type { Snippet } from "svelte";
  import { QueryClient, QueryClientProvider } from "@tanstack/svelte-query";
  import { spyOn } from "storybook/test";
  import { onDestroy, onMount } from "svelte";
  import { Toaster } from "svelte-sonner";

  interface Props {
    children: Snippet;
    glass?: boolean;
    pending?: boolean;
  }

  const { children, glass = false, pending = false }: Props = $props();

  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false, staleTime: Infinity } },
  });
  queryClient.setQueryData(["authContext"], { _tag: "Nothing" });

  onDestroy(() => queryClient.clear());

  onMount(() => {
    const originalFetch = globalThis.fetch;
    const fetchMock = spyOn(globalThis, "fetch").mockImplementation((input, init) => {
      const url = input instanceof Request ? input.url : String(input);
      if (!url.includes("/auth/")) return originalFetch(input, init);
      if (pending) return new Promise<Response>(() => {});

      return Promise.resolve(
        Response.json({ code: "INVALID_OTP", message: "Invalid code" }, { status: 400 }),
      );
    });

    return () => fetchMock.mockRestore();
  });

  onMount(() => {
    if (!glass) return;

    const hadDesktopClass = document.body.classList.contains("re-in-desktop-env");
    document.body.classList.add("re-in-desktop-env");

    return () => {
      if (!hadDesktopClass) document.body.classList.remove("re-in-desktop-env");
    };
  });
</script>

<div
  class="flex h-svh shrink-0 flex-col overflow-y-auto bg-background px-6 py-10 text-foreground"
  class:auth-story-glass={glass}
>
  <div class="mx-auto my-auto w-full max-w-sm shrink-0">
    <QueryClientProvider client={queryClient}> {@render children()} </QueryClientProvider>
  </div>
</div>

<Toaster />

<style>
  .auth-story-glass {
    background: color-mix(in srgb, hsl(var(--background)) 88%, hsl(var(--foreground)));
  }
</style>
