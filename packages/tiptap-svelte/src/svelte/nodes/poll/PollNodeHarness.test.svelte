<script lang="ts">
  import type { PollAttrs } from "@reintersect/tiptap/isomorphic";
  import type { PollData } from "./types";
  import { setRichContentInteractive } from "#svelte/richContentInteractive.ts";
  import { setPollDataAdapter } from "./dataAdapter";
  import PollNode from "./PollNode.svelte";

  interface Props {
    attrs: PollAttrs;
    polls: Readonly<Record<string, PollData>>;
  }

  const { attrs, polls }: Props = $props();

  // svelte-ignore state_referenced_locally -- this harness explicitly replaces attributes in its regression
  let currentAttrs = $state(attrs);
  let active = $state(true);
  setRichContentInteractive(() => active);
  setPollDataAdapter({
    selfMemberId: "author",
    usePoll: (args) => ({
      get current() {
        return polls[args().pollId];
      },
      get status() {
        return polls[args().pollId] === undefined ? "loading" : "complete";
      },
      stale: false,
      error: undefined,
      details: { source: "static" },
    }),
  });

  export const setActive = (value: boolean) => {
    active = value;
  };
  export const setAttrs = (value: PollAttrs) => {
    currentAttrs = value;
  };
</script>

<PollNode attrs={currentAttrs} />
