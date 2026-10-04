<script module lang="ts">
  import { m } from "@reintersect/copy/messages";
  import FacehashAvatar from "@reintersect/ui/components/FacehashAvatar";
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import ExternalPersonAvatar from "./ExternalPersonAvatar.svelte";

  const { Story } = defineMeta({
    title: "Connect/Identity/External person avatar",
    component: ExternalPersonAvatar,
  });

  const photoUrl = (fill: string) =>
    `data:image/svg+xml;utf8,${encodeURIComponent(
      `<svg xmlns="http://www.w3.org/2000/svg" width="96" height="96"><rect width="96" height="96" fill="${fill}"/><circle cx="48" cy="38" r="18" fill="#fde68a"/><rect x="18" y="62" width="60" height="40" rx="30" fill="#fde68a"/></svg>`,
    )}`;

  const MEMBER_PHOTO = photoUrl("#334155");
  const EXTERNAL_PHOTO = photoUrl("#7c3aed");
  const BROKEN_IMAGE = "data:image/png;base64,AAAA";

  const PALETTE = [
    { id: "actor-fiona", name: "Fiona Byrne" },
    { id: "actor-aaron", name: "Aaron Boodman" },
    { id: "actor-wile", name: "Wile Coyote" },
    { id: "actor-erik", name: "Erik Arvidsson" },
    { id: "actor-lena", name: "Lena Park" },
  ];

  const STACKS = [
    { size: "size-4", sizes: "16px", overlap: "-space-x-2" },
    { size: "size-5", sizes: "20px", overlap: "-space-x-1.5" },
    { size: "size-8", sizes: "32px", overlap: "-space-x-3" },
  ];
</script>

{#snippet stack({ size, sizes, overlap }: (typeof STACKS)[number])}
  <div class="flex items-center gap-2">
    <span class="flex items-center {overlap}" aria-hidden="true">
      <FacehashAvatar
        id="member-ada"
        name="Ada Park"
        {sizes}
        class="{size} ring-2 ring-background"
      />
      <ExternalPersonAvatar
        id="actor-fiona"
        name="Fiona Byrne"
        {sizes}
        class="{size} ring-2 ring-background"
      />
      <FacehashAvatar
        id="member-grace"
        name="Grace Hopper"
        imageUrl={MEMBER_PHOTO}
        {sizes}
        class="{size} ring-2 ring-background"
      />
      <ExternalPersonAvatar
        id="actor-wile"
        name="Wile Coyote"
        {sizes}
        class="{size} ring-2 ring-background"
      />
      <ExternalPersonAvatar
        id="actor-aaron"
        name="Aaron Boodman"
        imageUrl={EXTERNAL_PHOTO}
        {sizes}
        class="{size} ring-2 ring-background"
      />
    </span>
    <p class="text-xs leading-none text-muted-foreground">
      {m.connect_viewer_reply_count({ count: 5 })}
    </p>
  </div>
{/snippet}

{#snippet stacks()}
  {#each STACKS as entry (entry.size)}
    {@render stack(entry)}
  {/each}
{/snippet}

<Story name="Loading">
  <div class="flex items-center gap-2 bg-background p-6 text-foreground">
    <span class="flex items-center -space-x-2" aria-hidden="true">
      <FacehashAvatar
        id="member-ada"
        name="Ada Park"
        loading
        sizes="16px"
        class="size-4 ring-2 ring-background"
      />
      <FacehashAvatar
        id="member-grace"
        name="Grace Hopper"
        loading
        sizes="16px"
        class="size-4 ring-2 ring-background"
      />
      <ExternalPersonAvatar
        id="actor-fiona"
        name="Fiona Byrne"
        sizes="16px"
        class="size-4 ring-2 ring-background"
      />
    </span>
    <p class="text-xs leading-none text-muted-foreground">
      {m.connect_viewer_reply_count({ count: 3 })}
    </p>
  </div>
</Story>

<Story name="Empty" asChild>
  <ExternalPersonAvatar id="actor-fiona" name="Fiona Byrne" class="size-16" />
</Story>

<Story name="Populated" asChild>
  <ExternalPersonAvatar
    id="actor-aaron"
    name="Aaron Boodman"
    imageUrl={EXTERNAL_PHOTO}
    sizes="64px"
    class="size-16"
  />
</Story>

<Story name="Error" asChild>
  <ExternalPersonAvatar
    id="actor-erik"
    name="Erik Arvidsson"
    imageUrl={BROKEN_IMAGE}
    sizes="64px"
    class="size-16"
  />
</Story>

<Story name="Palette">
  <div class="flex items-center gap-3 p-6">
    {#each PALETTE as person (person.id)}
      <ExternalPersonAvatar id={person.id} name={person.name} class="size-10" />
    {/each}
  </div>
</Story>

<Story name="Stack" parameters={{ darkMode: { current: "light" } }}>
  <div class="flex flex-col gap-4 bg-background p-6 text-foreground">
    {@render stacks()}
  </div>
</Story>

<Story name="Stack (dark)" parameters={{ darkMode: { current: "dark" } }}>
  <div class="dark flex flex-col gap-4 bg-background p-6 text-foreground">
    {@render stacks()}
  </div>
</Story>
