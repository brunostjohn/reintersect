<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { partnersRow } from "$lib/components/slackImport/partners/partnersStoryFixtures";
  import PartnerInvites from "./PartnerInvites.svelte";
  import { partnerInvites } from "./partnerInvites";

  const { Story } = defineMeta({
    title: "Dashboard/Slack import/Partner invites",
    component: PartnerInvites,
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

  const INVITES = partnerInvites(partnersRow({ wizardStep: "announce" }));

  const ONE_POSTED = partnerInvites(
    partnersRow({ wizardStep: "announce", posted: ["ext-globex-launch"] }),
  );

  const SINGLE = partnerInvites(
    partnersRow({ wizardStep: "announce", offered: 1, withUnavailable: false }),
  );

  const NONE_SKIPPED: ReadonlySet<string> = new Set();

  const ONE_SKIPPED: ReadonlySet<string> = new Set(["ext-hooli-billing"]);

  const noop = () => undefined;
</script>

<Story
  name="Populated"
  args={{ invites: INVITES, workspace: "Acme", skipped: NONE_SKIPPED, onToggle: noop }}
/>

<Story
  name="One unticked"
  args={{ invites: INVITES, workspace: "Acme", skipped: ONE_SKIPPED, onToggle: noop }}
/>

<Story
  name="One already posted"
  args={{ invites: ONE_POSTED, workspace: "Acme", skipped: NONE_SKIPPED, onToggle: noop }}
/>

<Story
  name="Single partner"
  args={{ invites: SINGLE, workspace: "Acme", skipped: NONE_SKIPPED, onToggle: noop }}
/>

<Story
  name="Locked while sending"
  args={{
    invites: INVITES,
    workspace: "Acme",
    skipped: NONE_SKIPPED,
    locked: true,
    onToggle: noop,
  }}
/>

<Story
  name="Phone width"
  args={{ invites: INVITES, workspace: "Acme", skipped: NONE_SKIPPED, onToggle: noop }}
  globals={PHONE_390}
/>
