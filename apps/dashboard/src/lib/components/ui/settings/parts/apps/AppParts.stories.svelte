<script module lang="ts">
  import Cloud from "@lucide/svelte/icons/cloud";
  import Server from "@lucide/svelte/icons/server";
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import ChoiceCards from "./ChoiceCards.svelte";
  import CopyValue from "./CopyValue.svelte";
  import RuntimeWarningNotice from "./RuntimeWarningNotice.svelte";
  import SecretReveal from "./SecretReveal.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/Settings/Developer apps/Parts",
    parameters: { layout: "fullscreen" },
  });

  const FRAME = "mx-auto w-full max-w-[704px] space-y-4 px-4 py-10 sm:px-10";

  const SIGNING_SECRET = {
    label: "Signing secret",
    value: "whsec_MfJ3Kp9Qx2Lv8Rt5Wn1Ys7Bd4Gh6Zc0Ae",
    copyLabel: "Copy signing secret",
    secret: true,
  };

  const SECRETS = [
    { label: "Client ID", value: "rac_7f3k2m9q4xw8", copyLabel: "Copy client ID", secret: false },
    {
      label: "Client secret",
      value: "racs_q8Yt2LmV0pXk4NbR7sWd1Hc9Jf3Ge6Ua5Zo",
      copyLabel: "Copy client secret",
      secret: true,
    },
    SIGNING_SECRET,
  ];

  const HOSTING_OPTIONS = [
    {
      value: "reintersect" as const,
      icon: Cloud,
      title: "Hosted by Reintersect",
      description: "Deploy with the CLI or GitHub. We run it for you.",
    },
    {
      value: "self" as const,
      icon: Server,
      title: "Self-hosted",
      description: "Run it on your own server and give us its URL.",
    },
  ];
</script>

<Story name="Secrets shown once">
  <main class="min-h-screen bg-background text-foreground">
    <div class={FRAME}><SecretReveal secrets={SECRETS} /></div>
  </main>
</Story>

<Story name="Signing secret overlap">
  <main class="min-h-screen bg-background text-foreground">
    <div class={FRAME}>
      <SecretReveal
        secrets={[SIGNING_SECRET]}
        note="The old signing secret keeps working until Oct 6, 2026, 2:30 PM. After that, only the new one does."
      />
    </div>
  </main>
</Story>

<Story name="Runtime warnings">
  <main class="min-h-screen bg-background text-foreground">
    <div class={FRAME}>
      <RuntimeWarningNotice warning="RedeployFailed" />
      <RuntimeWarningNotice warning="TeardownFailed" />
    </div>
  </main>
</Story>

<Story name="Copy value">
  <main class="min-h-screen bg-background text-foreground">
    <div class={FRAME}>
      <CopyValue
        label="Name"
        value="_reintersect-challenge.status.acme.dev"
        copyLabel="Copy record name"
      />
      <CopyValue value="reintersect-app-verification=Hq7Ve2Bn9Ks4Wd1Xf6Gm3Jt8" copyLabel="Copy" />
    </div>
  </main>
</Story>

<Story name="Choice cards">
  <main class="min-h-screen bg-background text-foreground">
    <div class={FRAME}>
      <ChoiceCards
        legend="Where it runs"
        name="story-hosting"
        options={HOSTING_OPTIONS}
        value="reintersect"
      />
    </div>
  </main>
</Story>
