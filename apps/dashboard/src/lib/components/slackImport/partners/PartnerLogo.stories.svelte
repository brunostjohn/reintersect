<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import PartnerLogo from "./PartnerLogo.svelte";
  import { STORY_SHARED_TEAMS } from "./partnersStoryFixtures";

  const { Story } = defineMeta({
    title: "Dashboard/Slack import/Partner logo",
    component: PartnerLogo,
  });

  const [GLOBEX] = STORY_SHARED_TEAMS;

  const WITH_ICON = { teamId: "TGLOBEX", name: "Globex", iconUrl: GLOBEX?.iconUrl ?? null };

  const INITIALS = { teamId: "TINITECH", name: "Initech", iconUrl: null };

  const UNKNOWN = { teamId: "THOOLI", name: null, iconUrl: null };

  const BROKEN = {
    teamId: "TSOYLENT",
    name: "Soylent",
    iconUrl: "https://storybook.invalid/missing-team-icon.png",
  };
</script>

<Story name="Team icon" args={{ partner: WITH_ICON, class: "size-8" }} />

<Story name="Initials when Slack has no icon" args={{ partner: INITIALS, class: "size-8" }} />

<Story name="Unknown company" args={{ partner: UNKNOWN, class: "size-8" }} />

<Story name="Icon fails to load" args={{ partner: BROKEN, class: "size-8" }} />

<Story asChild name="Sizes">
  <div class="flex items-center gap-4 bg-background p-4">
    <PartnerLogo partner={WITH_ICON} class="size-5" />
    <PartnerLogo partner={WITH_ICON} class="size-6" />
    <PartnerLogo partner={WITH_ICON} class="size-8" />
    <PartnerLogo partner={UNKNOWN} class="size-6" />
    <PartnerLogo partner={UNKNOWN} class="size-8" />
  </div>
</Story>
