<script module lang="ts">
  import type { ReferralCodeRow } from "./types";
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import ReferralsPlayground from "./ReferralsPlayground.svelte";
  import ReferralsSettings from "./ReferralsSettings.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/Settings/Workspace referrals",
    parameters: { layout: "fullscreen" },
  });

  const DAY_MS = 24 * 60 * 60 * 1000;

  const PHONE_FRAME = "mx-auto max-w-[390px] border-x border-border/70";

  const storyReferral = (overrides: Partial<ReferralCodeRow> = {}): ReferralCodeRow => ({
    code: "K7QF2MXP",
    maxUses: 3,
    useCount: 1,
    expiresAt: null,
    revokedAt: null,
    ...overrides,
  });
</script>

{#snippet page(
  referral: "loading" | "error" | "empty" | ReferralCodeRow,
  phone = false,
  ensure: "succeeds" | "fails" | "hangs" = "succeeds",
)}
  <ReferralsPlayground {referral} {ensure}>
    <div class={phone ? PHONE_FRAME : undefined}><ReferralsSettings /></div>
  </ReferralsPlayground>
{/snippet}

<Story name="Loading">{@render page("loading")}</Story>

<Story name="Failed to load">{@render page("error")}</Story>

<Story name="Creating a missing link">{@render page("empty", false, "hangs")}</Story>

<Story name="Couldn't create a missing link">{@render page("empty", false, "fails")}</Story>

<Story name="No link after creating one">{@render page("empty")}</Story>

<Story name="Two of three left">{@render page(storyReferral())}</Story>

<Story name="Last one left">{@render page(storyReferral({ useCount: 2 }))}</Story>

<Story name="All used">{@render page(storyReferral({ useCount: 3 }))}</Story>

<Story name="Revoked">{@render page(storyReferral({ revokedAt: Date.now() - DAY_MS }))}</Story>

<Story name="Expired">{@render page(storyReferral({ expiresAt: Date.now() - DAY_MS }))}</Story>

<Story name="Raised limit">{@render page(storyReferral({ maxUses: 10, useCount: 4 }))}</Story>

<Story name="No limit">{@render page(storyReferral({ maxUses: null, useCount: 12 }))}</Story>

<Story name="Phone width">{@render page(storyReferral(), true)}</Story>

<Story name="Phone width, loading">{@render page("loading", true)}</Story>
