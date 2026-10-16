<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import BlockUiStoryHarness from "#svelte/nodes/blockUi/frame/BlockUiStoryHarness.svelte";
  import { badge, block, text, uiText } from "#svelte/nodes/blockUi/frame/storyTree.ts";

  const { Story } = defineMeta({
    title: "Tiptap/Block UI/Data/Badge",
    component: BlockUiStoryHarness,
  });

  const TONES = block(
    "Badges in every tone",
    uiText(
      undefined,
      badge({ label: "Neutral" }),
      badge({ label: "Beta", tone: "info" }),
      badge({ label: "Passing", tone: "success" }),
      badge({ label: "Flaky", tone: "warning" }),
      badge({ label: "Broken", tone: "danger" }),
    ),
    uiText(
      undefined,
      text("Deploy to production "),
      badge({ label: "Needs review", tone: "warning" }),
    ),
  );

  const SWATCHES = block(
    "Label swatches sit as a dot on a neutral chip",
    uiText(
      undefined,
      badge({ label: "bug", swatch: "#d73a4a" }),
      badge({ label: "enhancement", swatch: "#a2eeef" }),
      badge({ label: "good first issue", swatch: "#7057ff" }),
      badge({ label: "wontfix", swatch: "#ffffff" }),
      badge({ label: "infra", swatch: "#000000" }),
    ),
  );

  const ICONS = block(
    "Only neutral badges take an icon",
    uiText(
      undefined,
      badge({ label: "Pinned", icon: "pin" }),
      badge({ label: "Billing", icon: "credit-card" }),
      badge({ label: "App", icon: "app" }),
    ),
  );

  const LONG = block(
    "Long labels wrap as a unit and clamp at two lines",
    uiText(
      undefined,
      badge({ label: "Quarterly revenue reconciliation", tone: "danger" }),
      badge({ label: "Quarterly revenue reconciliation" }),
      text(" beside some text that keeps going."),
    ),
  );
</script>

<Story name="Tones" args={{ tree: TONES }} />
<Story name="Tones, dark" args={{ tree: TONES, theme: "dark" }} />
<Story name="Tones, in a reply thread" args={{ tree: TONES, surface: "thread" }} />
<Story name="Label swatches" args={{ tree: SWATCHES }} />
<Story name="Label swatches, dark" args={{ tree: SWATCHES, theme: "dark" }} />
<Story name="With icons" args={{ tree: ICONS }} />
<Story name="Long labels, narrow" args={{ tree: LONG, width: "narrow" }} />
