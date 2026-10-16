<script module lang="ts">
  import { LUCIDE_ICON_NAMES } from "@reintersect/tiptap/isomorphic/blockUi";
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import BlockUiStoryHarness from "#svelte/nodes/blockUi/frame/BlockUiStoryHarness.svelte";
  import {
    block,
    header,
    icon,
    line,
    node,
    text,
    uiText,
  } from "#svelte/nodes/blockUi/frame/storyTree.ts";

  const { Story } = defineMeta({
    title: "Tiptap/Block UI/Text/Icon",
    component: BlockUiStoryHarness,
  });

  const DARK = { darkMode: { current: "dark" } };

  const ALLOWED = block(
    "Every allowed icon",
    node(
      "uiFacts",
      undefined,
      LUCIDE_ICON_NAMES.map((name) =>
        node("uiFact", { label: name }, [icon(name), text(` ${name}`)]),
      ),
    ),
  );

  const TONES = block(
    "Toned icons always carry a spoken label",
    uiText(
      undefined,
      icon("circle-check", { tone: "success", label: "Passed" }),
      text(" Checks passed"),
    ),
    uiText(
      undefined,
      icon("triangle-alert", { tone: "warning", label: "Freeze" }),
      text(" Change freeze on Friday"),
    ),
    uiText(
      undefined,
      icon("circle-x", { tone: "danger", label: "Failed" }),
      text(" 3 checks failed"),
    ),
    uiText(
      undefined,
      icon("info", { tone: "info", label: "Update" }),
      text(" A new version is available"),
    ),
    uiText(
      undefined,
      icon("lock", { label: "Private" }),
      text(" Visible to the security team only"),
    ),
  );

  const APP = block(
    "The app icon inline and in a header",
    header({ title: [text("Weekly deploy digest")], leading: [icon("app")] }),
    uiText(undefined, icon("app", { label: "Acme Deploys" }), text(" sent 12 deploys this week.")),
  );

  const INLINE = block(
    "Icons follow the text they sit in",
    uiText(undefined, icon("rocket"), text(" Body text")),
    uiText({ muted: true }, icon("rocket"), text(" Muted text")),
    line("Icons sit on the text baseline.", { muted: true }),
  );

  const TONE_WITHOUT_LABEL = block(
    "A toned icon without a label is dropped",
    uiText(undefined, icon("circle-x", { tone: "danger" }), text(" Nothing precedes this text.")),
  );
</script>

<Story name="Allowed icons" args={{ tree: ALLOWED, width: "wide" }} />
<Story name="Allowed icons, dark" args={{ tree: ALLOWED, width: "wide" }} parameters={DARK} />
<Story name="Tones and labels" args={{ tree: TONES }} />
<Story name="Tones and labels, dark" args={{ tree: TONES, theme: "dark" }} />
<Story name="App icon" args={{ tree: APP }} />
<Story
  name="App icon without an image"
  args={{ tree: APP, host: { attribution: { name: "Acme Deploys" } } }}
/>
<Story name="Inline" args={{ tree: INLINE }} />
<Story name="Tone without a label" args={{ tree: TONE_WITHOUT_LABEL }} />
