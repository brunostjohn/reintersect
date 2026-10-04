<script lang="ts">
  import { provideServerFaces } from "#lib/serverFaces.js";
  import FacehashAvatar from "./FacehashAvatar.svelte";

  interface Props {
    imageUrl: string;
  }

  const { imageUrl }: Props = $props();

  provideServerFaces();
</script>

<FacehashAvatar id="person-ada" name="Ada Lovelace" {imageUrl} />
