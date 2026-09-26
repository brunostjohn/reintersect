<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import AvatarDataStoryProvider from "$storybook/AvatarDataStoryProvider.svelte";
  import AvatarStack from "./AvatarStack.svelte";

  const NAMES = [
    ["Sam", "Rivera"],
    ["Alex", "Morgan"],
    ["Priya", "Shah"],
    ["Mateo", "Lopez"],
    ["June", "Park"],
    ["Noah", "Williams"],
    ["Lena", "Fischer"],
  ] as const;

  const ENTRIES = NAMES.map(([firstName, lastName]) => {
    const key = firstName.toLowerCase();

    return {
      id: `entry-${key}`,
      memberId: `member-${key}`,
      user: {
        id: `user-${key}`,
        name: `${firstName} ${lastName}`,
        firstName,
        lastName,
        image: null,
      },
    };
  });

  const UNRESOLVED_ENTRIES = ENTRIES.slice(0, 4).map(({ id, memberId }) => ({ id, memberId }));

  const { Story } = defineMeta({
    title: "Dashboard/UI/Avatar stack",
    component: AvatarStack,
    parameters: { layout: "centered" },
  });
</script>

{#snippet stack(count: number, size: "xs" | "sm")}
  <AvatarDataStoryProvider>
    <AvatarStack entries={ENTRIES.slice(0, count)} {size} label={`${count} people reacted`} />
  </AvatarDataStoryProvider>
{/snippet}

<Story asChild name="One (xs)">{@render stack(1, "xs")}</Story>

<Story asChild name="Three (xs)">{@render stack(3, "xs")}</Story>

<Story asChild name="Seven (xs)">{@render stack(7, "xs")}</Story>

<Story asChild name="One (sm)">{@render stack(1, "sm")}</Story>

<Story asChild name="Three (sm)">{@render stack(3, "sm")}</Story>

<Story asChild name="Seven (sm)">{@render stack(7, "sm")}</Story>

<Story asChild name="Empty">{@render stack(0, "sm")}</Story>

<Story asChild name="Loading unresolved people">
  <AvatarDataStoryProvider>
    <AvatarStack entries={UNRESOLVED_ENTRIES} size="sm" label="4 people reacted" />
  </AvatarDataStoryProvider>
</Story>
