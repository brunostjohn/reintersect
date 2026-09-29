<script lang="ts">
  import type { PollAttrs } from "@reintersect/tiptap/isomorphic";
  import { type QueryClient, setQueryClientContext } from "@tanstack/svelte-query";
  import { setRichContentInteractive } from "#svelte/richContentInteractive.ts";
  import PollNode from "./PollNode.svelte";

  interface Props {
    attrs: PollAttrs;
    client: QueryClient;
  }

  const { attrs, client }: Props = $props();

  // svelte-ignore state_referenced_locally -- the provider owns its client for the mounted lifetime
  setQueryClientContext(client);
  // svelte-ignore state_referenced_locally -- this harness explicitly replaces attributes in its regression
  let currentAttrs = $state(attrs);
  let active = $state(true);
  setRichContentInteractive(() => active);

  export const setActive = (value: boolean) => {
    active = value;
  };
  export const setAttrs = (value: PollAttrs) => {
    currentAttrs = value;
  };
</script>

<PollNode attrs={currentAttrs} />
