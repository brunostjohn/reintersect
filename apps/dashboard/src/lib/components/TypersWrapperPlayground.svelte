<script lang="ts">
  import type { StoryTheme } from "$lib/components/circleChat/primitives/PrimitiveStoryFrame.svelte";
  import { setContext } from "svelte";
  import PrimitiveStoryFrame from "$lib/components/circleChat/primitives/PrimitiveStoryFrame.svelte";
  import { ZERO_CONTEXT_KEY } from "$lib/components/zero";
  import TypersWrapper from "./TypersWrapper.svelte";

  interface Profile {
    id: string;
    firstName: string;
    lastName: string;
    image?: string | null;
    imageTransformedAt?: number | null;
  }

  interface Props {
    typers: string[];
    profiles?: Profile[];
    state?: "loading" | "complete" | "error";
    onMembersQuery?: (typers: readonly string[]) => void;
    theme?: StoryTheme;
  }

  const {
    typers,
    profiles = [],
    state = "complete",
    onMembersQuery,
    theme = "dark",
  }: Props = $props();

  setContext(ZERO_CONTEXT_KEY, {
    clientID: "typing-story",
    context: { memberId: "self", orgId: "workspace", userId: "self-user" },
    current: {},
    destroyView: () => undefined,
    materialize: (
      _query: unknown,
      _refetch: unknown,
      _options: unknown,
      args: { typers: string[] },
    ) => {
      onMembersQuery?.(args.typers);

      return {
        get current() {
          return profiles
            .filter(({ id }) => args.typers.includes(id))
            .map(({ id, firstName, lastName, image = null, imageTransformedAt = null }) => ({
              id,
              user: { firstName, lastName, image, imageTransformedAt },
            }));
        },
        get details() {
          if (state === "loading") return { type: "unknown" };
          if (state === "error") {
            return { type: "error", error: { name: "QueryError", message: "Unavailable" } };
          }
          return { type: "complete" };
        },
        destroy: () => undefined,
        updateTTL: () => undefined,
      };
    },
  });
</script>

<PrimitiveStoryFrame {theme}>
  <TypersWrapper {typers} />
</PrimitiveStoryFrame>
