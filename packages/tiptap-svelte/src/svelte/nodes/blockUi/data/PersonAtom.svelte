<script lang="ts">
  import type { Person as PersonAttrs } from "@reintersect/tiptap/isomorphic/blockUi";
  import { Struct } from "effect";
  import Person from "#svelte/nodes/blockUi/data/person/Person.svelte";
  import { useInsideTitleLink } from "#svelte/nodes/blockUi/primitives/BlockUiTitleLink.svelte";

  interface Props {
    attrs: PersonAttrs;
  }

  const { attrs }: Props = $props();

  const inert = useInsideTitleLink();

  const shown = $derived(inert ? Struct.omit(attrs, "href", "memberId") : attrs);
</script>

<Person attrs={shown} />
