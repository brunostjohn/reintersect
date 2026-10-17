<script lang="ts">
  import type { ActivityPersonView } from "./types";
  import { cn, FacehashAvatar } from "@reintersect/ui";
  import { buildAvatarSrcset } from "$lib/attachments/imageSources";
  import { wrapApollo } from "$lib/utils";

  interface Props {
    person: ActivityPersonView;
    sizes?: string;
    class?: string;
  }

  const { person, sizes = "16px", class: className }: Props = $props();
</script>

<FacehashAvatar
  id={person.id}
  name={person.name}
  imageUrl={wrapApollo(person.image)}
  srcset={buildAvatarSrcset({ image: person.image, imageTransformedAt: person.imageTransformedAt })}
  {sizes}
  class={cn("size-4", className)}
/>
