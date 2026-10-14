<script lang="ts">
  import type { Snippet } from "svelte";
  import { MEMBER_COUNT_LIMIT } from "@reintersect/zero";
  import { getContext, setContext } from "svelte";
  import { ZERO_CONTEXT_KEY } from "$lib/components/zero";

  type MaterializeArgs = [
    query: unknown,
    refetch: () => void,
    options: unknown,
    args: unknown,
    queryName?: string,
  ];

  interface StoryZero {
    readonly materialize: (...args: MaterializeArgs) => unknown;
  }

  interface Props {
    memberCount: number;
    children: Snippet;
  }

  const { memberCount, children }: Props = $props();

  const parent = getContext<StoryZero>(ZERO_CONTEXT_KEY);

  const countRows = () =>
    Array.from({ length: Math.min(memberCount, MEMBER_COUNT_LIMIT) }, (_, index) => ({
      id: `team-member-count-${index}`,
    }));

  const materialize = (...args: MaterializeArgs) =>
    args[4] === "circles.memberPage"
      ? {
          current: countRows(),
          details: { type: "complete" as const },
          destroy: () => undefined,
          updateTTL: () => undefined,
        }
      : parent.materialize(...args);

  setContext(ZERO_CONTEXT_KEY, { ...parent, materialize });
</script>

{@render children()}
