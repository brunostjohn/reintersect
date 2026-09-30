<script module lang="ts">
  import type { RecapGuest } from "./recapGuests";
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import AvatarDataStoryProvider from "$storybook/AvatarDataStoryProvider.svelte";
  import RecapSendToGuestsDialog from "./RecapSendToGuestsDialog.svelte";
  import RecapSendToGuestsPlayground from "./RecapSendToGuestsPlayground.svelte";
  import RecapSendToGuestsRow from "./RecapSendToGuestsRow.svelte";
  import { recapSends } from "./recapGuests";

  const { Story } = defineMeta({
    title: "Dashboard/Calls/Recap send to guests",
    parameters: {
      layout: "fullscreen",
      docs: {
        description: {
          component:
            "With the workspace's guest recap emails off, the member recap ends with a quiet row saying whether guests have the recap, and a dialog where any circle member picks who gets the summary.",
        },
      },
    },
  });

  const PHONE = { viewport: { value: "mobile1", isRotated: false } };

  const NOW = Date.UTC(2026, 8, 29, 20, 20);
  const MINUTE = 60_000;

  const guest = (name: string, email: string, sentAt: number | null = null): RecapGuest => ({
    inviteId: `invite-${email}`,
    name,
    email,
    sentAt,
  });

  const ALEX = guest("Alex Chen", "alex@northwind.com");
  const SAM = guest("Sam Ortiz", "sam@northwind.com");
  const NAMELESS = guest("priya@northwind.com", "priya@northwind.com");
  const ALEX_SENT = guest("Alex Chen", "alex@northwind.com", NOW - 6 * MINUTE);
  const SAM_SENT = guest("Sam Ortiz", "sam@northwind.com", NOW - 6 * MINUTE);
  const LONG = guest(
    "Maximiliana Oyelaran-Featherstonehaugh",
    "maximiliana.oyelaran-featherstonehaugh@procurement.northwind-holdings.com",
  );
  const MANY = Array.from({ length: 14 }, (_, index) =>
    guest(`Guest ${index + 1}`, `guest${index + 1}@northwind.com`, index < 3 ? NOW : null),
  );

  const noop = () => undefined;
</script>

{#snippet row(guests: readonly RecapGuest[])}
  <div class="mx-auto max-w-[46rem] p-6">
    <RecapSendToGuestsRow sends={recapSends(guests)} nowMs={NOW} onOpen={noop} />
  </div>
{/snippet}

{#snippet dialog(guests: readonly RecapGuest[], pending = false)}
  <RecapSendToGuestsDialog open {guests} {pending} nowMs={NOW} onSend={noop} />
{/snippet}

<Story name="Row, not sent yet">{@render row([ALEX, SAM])}</Story>

<Story name="Row, sent to one guest">{@render row([ALEX_SENT, SAM])}</Story>

<Story name="Row, sent to both at once">{@render row([ALEX_SENT, SAM_SENT])}</Story>

<Story name="Row, sent at two times">
  {@render row([ALEX_SENT, guest("Sam Ortiz", "sam@northwind.com", NOW - 2 * 60 * MINUTE)])}
</Story>

<Story name="Row, sent yesterday">
  {@render row([guest("Alex Chen", "alex@northwind.com", NOW - 26 * 60 * MINUTE)])}
</Story>

<Story name="Phone row, long names" globals={PHONE}>
  {@render row([
    guest(LONG.name, LONG.email, NOW - 6 * MINUTE),
    guest("Sam Ortiz", "sam@northwind.com", NOW - 6 * MINUTE),
  ])}
</Story>

<Story name="Dialog, nobody has it yet">{@render dialog([ALEX, SAM, NAMELESS])}</Story>

<Story name="Dialog, one guest already has it">{@render dialog([ALEX_SENT, SAM])}</Story>

<Story name="Dialog, everyone already has it">{@render dialog([ALEX_SENT, SAM_SENT])}</Story>

<Story name="Dialog, sending">{@render dialog([ALEX, SAM], true)}</Story>

<Story name="Dialog, long name and email">{@render dialog([LONG, SAM])}</Story>

<Story name="Dialog, many guests">{@render dialog(MANY)}</Story>

<Story name="Phone dialog" globals={PHONE}>{@render dialog([ALEX_SENT, SAM, NAMELESS])}</Story>

<Story name="Phone dialog, sending" globals={PHONE}>{@render dialog([ALEX, SAM], true)}</Story>

<Story name="In the recap, not sent yet" asChild>
  <AvatarDataStoryProvider>
    <RecapSendToGuestsPlayground />
  </AvatarDataStoryProvider>
</Story>

<Story name="In the recap, sent" asChild>
  <AvatarDataStoryProvider>
    <RecapSendToGuestsPlayground sent />
  </AvatarDataStoryProvider>
</Story>

<Story name="Phone, in the recap" asChild globals={PHONE}>
  <AvatarDataStoryProvider>
    <RecapSendToGuestsPlayground />
  </AvatarDataStoryProvider>
</Story>
