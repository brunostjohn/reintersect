<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import BlockUiStoryHarness from "#svelte/nodes/blockUi/frame/BlockUiStoryHarness.svelte";
  import {
    block,
    isoFromNow,
    line,
    node,
    text,
    time,
    uiText,
  } from "#svelte/nodes/blockUi/frame/storyTree.ts";

  const { Story } = defineMeta({
    title: "Tiptap/Block UI/Layout/Row",
    component: BlockUiStoryHarness,
  });

  const link = (label: string) =>
    node("uiButton", { buttonType: "link", label, href: "https://example.com/" });

  const copy = (label: string, value: string) =>
    node("uiButton", { buttonType: "copy", label, copy: value, icon: "copy", iconOnly: true });

  const people = Array.from({ length: 9 }, (_, index) => ({ name: `Teammate ${index + 1}` }));

  const ACCESSORIES = block(
    "Rows of text with accessory buttons",
    node("uiRow", undefined, [line("Release notes drafted"), link("Open")]),
    node("uiRow", undefined, [
      uiText(undefined, text("Closes "), time(isoFromNow(2 * 86_400_000), "relative")),
      link("Calendar"),
      copy("Copy invite", "https://example.com/invite"),
    ]),
    node("uiRow", undefined, [
      line("Attending", { muted: true }),
      node("uiAvatarStack", { people }),
      link("RSVP"),
    ]),
  );

  const LONG = block(
    "A long row wraps its accessories under the text",
    node("uiRow", undefined, [
      line(
        "Migrate every billing webhook consumer to the signed v2 envelope before the legacy endpoint is switched off",
      ),
      link("Open ticket"),
      link("Runbook"),
    ]),
  );

  const SINGLE = block(
    "A row with one child renders that child alone",
    node("uiRow", undefined, [line("Only child, no row wrapper.")]),
  );
</script>

<Story name="Accessories" args={{ tree: ACCESSORIES }} />
<Story name="Accessories, dark" args={{ tree: ACCESSORIES, theme: "dark" }} />
<Story name="Accessories, narrow" args={{ tree: ACCESSORIES, width: "narrow" }} />
<Story name="Long text, narrow" args={{ tree: LONG, width: "narrow" }} />
<Story name="Single child unwrapped" args={{ tree: SINGLE }} />
