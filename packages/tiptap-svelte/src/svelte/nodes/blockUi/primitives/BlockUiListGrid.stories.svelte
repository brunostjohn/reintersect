<script module lang="ts">
  import type { JSONContent } from "@tiptap/core";
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import BlockUiDataStoryHarness from "#svelte/nodes/blockUi/data/BlockUiDataStoryHarness.svelte";
  import { badge, node, person, status, text } from "#svelte/nodes/blockUi/data/storyNodes.ts";

  const { Story } = defineMeta({
    title: "Tiptap/Block UI/Primitives/ListGrid",
    component: BlockUiDataStoryHarness,
  });

  interface ItemParts {
    readonly href?: string;
    readonly leading?: ReadonlyArray<JSONContent>;
    readonly title: string;
    readonly description?: string;
    readonly trailing?: ReadonlyArray<JSONContent>;
  }

  const item = ({ href, leading, title, description, trailing }: ItemParts) =>
    node("uiItem", href === undefined ? {} : { href }, [
      ...(leading === undefined ? [] : [node("uiItemLeading", {}, leading)]),
      node("uiItemTitle", {}, [text(title)]),
      ...(description === undefined ? [] : [node("uiItemDescription", {}, [text(description)])]),
      ...(trailing === undefined ? [] : [node("uiItemTrailing", {}, trailing)]),
    ]);

  const ITEMS = node("uiItemList", {}, [
    item({
      leading: [status("running")],
      title: "Deploy web to production",
      description: "Triggered by the release train after the last merge to main.",
      trailing: [text("2m 14s")],
    }),
    item({
      title: "Run unit tests without a leading glyph",
      trailing: [badge({ label: "main", icon: "git-branch" })],
    }),
    item({
      href: "https://linear.app/acme/issue/ENG-1",
      leading: [status("failure")],
      title: "ENG-1 Checkout times out at night when the payment provider batches",
      description:
        "A description long enough to need Show more in a narrow block. It mentions the customer, the reproduction steps, the suspected root cause and the follow-up owner, so it keeps going past three lines.",
      trailing: [badge({ label: "Urgent", tone: "danger" }), status("blocked")],
    }),
    item({
      href: "https://linear.app/acme/issue/ENG-2",
      title: "ENG-2 Retry webhooks with backoff",
    }),
  ]);

  const FACTS = node("uiFacts", {}, [
    node("uiFact", { label: "Owner" }, [person({ name: "Grace Hopper" })]),
    node("uiFact", { label: "Status" }, [status("warning", "Monitoring")]),
    node("uiFact", { label: "A label of thirty-two characters" }, [text("Short value")]),
    node("uiFact", { label: "Summary" }, [
      text("Checkout times out when the payment provider takes longer than eight seconds."),
    ]),
  ]);

  const STEPS = node("uiSteps", {}, [
    node("uiStep", { state: "success", label: "Build image", description: "Finished in 1m 12s" }),
    node("uiStep", { state: "running", label: "Deploy to 12 regions" }),
    node("uiStep", {
      state: "queued",
      label: "A step label long enough to wrap onto a second line inside a narrow block",
      description:
        "The connector keeps the same geometry whatever the text height, from below one glyph to the next.",
    }),
    node("uiStep", { state: "neutral", label: "Announce release" }),
  ]);

  const META = node("uiMetaList", {}, [
    node("uiMetaItem", { icon: "git-branch" }, [text("main")]),
    node("uiMetaItem", { icon: "clock" }, [text("Updated 4 min ago")]),
    node("uiMetaItem", {}, [status("success", "Checks passed")]),
    node("uiMetaItem", { icon: "hash" }, [text("9f1c2e7b4a6d8e0f2b3c4d5e6f708192a3b4c5d6")]),
  ]);

  const EVERY_FAMILY = [ITEMS, FACTS, STEPS, META];
</script>

<Story name="At 320" args={{ content: EVERY_FAMILY, width: "narrow" }} />
<Story name="At 560" args={{ content: EVERY_FAMILY, width: "regular" }} />
<Story name="At 320, dark" args={{ content: EVERY_FAMILY, width: "narrow", theme: "dark" }} />
<Story name="At 560, dark" args={{ content: EVERY_FAMILY, width: "regular", theme: "dark" }} />
