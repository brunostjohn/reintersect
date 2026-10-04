<script lang="ts">
  import type { RpcGroup } from "@effect/rpc";
  import { ChatImportJoinRPC } from "@reintersect/backend/client";
  import { QueryClient, QueryClientProvider } from "@tanstack/svelte-query";
  import { Effect } from "effect";
  import { spyOn } from "storybook/test";
  import { onDestroy } from "svelte";
  import { type RpcHandlers, respondToRpc, rpcRoute } from "$lib/story/fakeBackend/rpcFraming";
  import DiscordJoinPage from "./DiscordJoinPage.svelte";
  import { STORY_SIGNED_IN, STORY_SIGNED_OUT } from "./joinStoryFixtures";

  interface Props {
    handlers: RpcHandlers<RpcGroup.Rpcs<typeof ChatImportJoinRPC>>;
    signedIn?: boolean;
  }

  const { handlers, signedIn = false }: Props = $props();

  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false, staleTime: Infinity } },
  });
  // svelte-ignore state_referenced_locally: a story renders one fixed session
  queryClient.setQueryData(["authContext"], signedIn ? STORY_SIGNED_IN : STORY_SIGNED_OUT);

  // svelte-ignore state_referenced_locally: a story renders one fixed backend
  const route = rpcRoute(ChatImportJoinRPC)(handlers);
  const originalFetch = globalThis.fetch;

  const answer = (request: Request) =>
    Effect.runPromise(
      Effect.promise(() => request.text()).pipe(
        Effect.flatMap((body) => respondToRpc(route, body)),
        Effect.map(
          (lines) =>
            new Response(lines, { status: 200, headers: { "content-type": "application/ndjson" } }),
        ),
      ),
    );

  const fetchMock = spyOn(globalThis, "fetch").mockImplementation((input, init) => {
    const request = new Request(input, init);

    if (request.url.includes("/rpc/chat-import-join")) return answer(request);
    if (request.url.includes("/auth/")) return new Promise<Response>(() => undefined);

    return originalFetch(input, init);
  });

  onDestroy(() => {
    fetchMock.mockRestore();
    queryClient.clear();
  });
</script>

<div class="flex h-svh shrink-0 flex-col overflow-y-auto bg-background p-6 text-foreground md:p-10">
  <div class="mx-auto my-auto w-full max-w-sm shrink-0">
    <QueryClientProvider client={queryClient}>
      <DiscordJoinPage />
    </QueryClientProvider>
  </div>
</div>
