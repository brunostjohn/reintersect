<script module lang="ts">
  import type { PartnerChannel } from "./types";
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import PartnerChannelRow from "./PartnerChannelRow.svelte";
  import { storyPartnerEntry } from "./partnersStoryFixtures";

  const { Story } = defineMeta({
    title: "Dashboard/Slack import/Partner channel row",
    component: PartnerChannelRow,
    parameters: {
      viewport: {
        options: {
          phone390: {
            name: "Phone 390 x 844",
            styles: { width: "390px", height: "844px" },
            type: "mobile",
          },
        },
      },
    },
  });

  const PHONE_390 = { viewport: { value: "phone390", isRotated: false } } as const;

  const GLOBEX = storyPartnerEntry("ext-globex-launch");

  const LONG_NAMES: PartnerChannel = {
    ...GLOBEX,
    id: "ext-globex-quarterly-planning",
    name: "ext-globex-quarterly-planning-and-launch-coordination",
    partner: { ...GLOBEX.partner, name: "Globex International Holdings and Partners" },
    circle: GLOBEX.circle && {
      ...GLOBEX.circle,
      name: "Globex quarterly planning and launch coordination",
    },
  };

  const noop = () => undefined;
</script>

{#snippet list(entries: readonly PartnerChannel[], checked = true, locked = false)}
  <ul
    class="w-full max-w-xl divide-y divide-border/50 overflow-hidden rounded-xl border border-border/70 bg-background text-foreground"
  >
    {#each entries as entry (entry.id)}
      <PartnerChannelRow {entry} {checked} {locked} onCheckedChange={noop} />
    {/each}
  </ul>
{/snippet}

<Story asChild name="Connect on"> {@render list([GLOBEX])} </Story>

<Story asChild name="Connect off"> {@render list([GLOBEX], false)} </Story>

<Story asChild name="Locked while saving"> {@render list([GLOBEX], true, true)} </Story>

<Story asChild name="Several partners">
  {@render list([storyPartnerEntry("ext-initech-pilot")])}
</Story>

<Story asChild name="Unknown partner">
  {@render list([storyPartnerEntry("ext-hooli-billing")])}
</Story>

<Story asChild name="Shares a circle">
  {@render list([storyPartnerEntry("ext-soylent-escalations")])}
</Story>

<Story asChild name="Folded into a conversation">
  {@render list([storyPartnerEntry("ext-vandelay-rfp")])}
</Story>

<Story asChild name="Stays in Slack">
  {@render list([storyPartnerEntry("ext-wonka-archive")])}
</Story>

<Story asChild name="Long names"> {@render list([LONG_NAMES])} </Story>

<Story asChild name="Phone width" globals={PHONE_390}>
  {@render list([GLOBEX, storyPartnerEntry("ext-soylent-escalations"), LONG_NAMES])}
</Story>
