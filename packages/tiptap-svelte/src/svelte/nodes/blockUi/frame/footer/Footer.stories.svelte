<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import BlockUiStoryHarness from "#svelte/nodes/blockUi/frame/BlockUiStoryHarness.svelte";
  import {
    block,
    footer,
    header,
    isoFromNow,
    line,
    node,
    text,
    time,
    uiText,
  } from "#svelte/nodes/blockUi/frame/storyTree.ts";

  const { Story } = defineMeta({
    title: "Tiptap/Block UI/Frame/Footer",
    component: BlockUiStoryHarness,
  });

  const HEADER = header({ title: [text("Where should the offsite be?")] });

  const BODY = line("Lisbon leads with 4 of 7 votes.");

  const SYNCED = block(
    "Offsite venue poll, synced recently",
    HEADER,
    BODY,
    footer(uiText(undefined, text("Synced "), time(isoFromNow(-3 * 60_000), "relative"))),
  );

  const META = block(
    "Offsite venue poll, closing soon",
    HEADER,
    BODY,
    footer(
      node("uiMetaList", undefined, [
        node("uiMetaItem", undefined, [
          text("Closes "),
          time(isoFromNow(6 * 86_400_000), "relative"),
        ]),
        node("uiMetaItem", undefined, [text("7 votes")]),
      ]),
    ),
  );

  const NONE = block("Offsite venue poll", HEADER, BODY);

  const LONG = block(
    "Offsite venue poll with a long footer",
    HEADER,
    BODY,
    footer(
      line(
        "Votes are anonymous. Results stay visible to everyone in the circle after the poll closes, and the organiser can reopen it once.",
      ),
    ),
  );
</script>

<Story name="Synced line" args={{ tree: SYNCED }} />
<Story name="Synced line, dark" args={{ tree: SYNCED, theme: "dark" }} />
<Story name="Meta list" args={{ tree: META }} />
<Story name="Attribution only" args={{ tree: NONE }} />
<Story name="Long footer clamps, narrow" args={{ tree: LONG, width: "narrow" }} />
