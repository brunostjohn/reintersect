<script module lang="ts">
  import type { JSONContent } from "@tiptap/core";
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { Array } from "effect";
  import BlockUiDataStoryHarness from "#svelte/nodes/blockUi/data/BlockUiDataStoryHarness.svelte";
  import { badge, node, person, status, text } from "#svelte/nodes/blockUi/data/storyNodes.ts";

  const { Story } = defineMeta({
    title: "Tiptap/Block UI/Data/Item List",
    component: BlockUiDataStoryHarness,
  });

  interface ItemParts {
    readonly href?: string;
    readonly leading?: ReadonlyArray<JSONContent>;
    readonly title: ReadonlyArray<JSONContent>;
    readonly description?: ReadonlyArray<JSONContent>;
    readonly trailing?: ReadonlyArray<JSONContent>;
  }

  const item = ({ href, leading, title, description, trailing }: ItemParts) =>
    node("uiItem", href === undefined ? {} : { href }, [
      ...(leading === undefined ? [] : [node("uiItemLeading", {}, leading)]),
      node("uiItemTitle", {}, title),
      ...(description === undefined ? [] : [node("uiItemDescription", {}, description)]),
      ...(trailing === undefined ? [] : [node("uiItemTrailing", {}, trailing)]),
    ]);

  const POPULATED = [
    node("uiItemList", {}, [
      item({
        leading: [status("running", "Running")],
        title: [text("Deploy web to production")],
        description: [text("Triggered by "), person({ name: "Ada Lovelace" })],
        trailing: [text("2m 14s")],
      }),
      item({
        leading: [status("success", "Passed")],
        title: [text("Run unit tests")],
        description: [text("412 passed, 0 failed")],
        trailing: [badge({ label: "main", icon: "git-branch" })],
      }),
      item({
        leading: [status("failure", "Failed")],
        title: [text("Lint workspace")],
        trailing: [text("38s")],
      }),
    ]),
  ];

  const LINKED = [
    node("uiItemList", {}, [
      item({
        href: "https://linear.app/acme/issue/ENG-1",
        title: [text("ENG-1 Checkout times out at night")],
        description: [text("Payments squad")],
        trailing: [badge({ label: "Urgent", tone: "danger" })],
      }),
      item({
        href: "https://linear.app/acme/issue/ENG-2",
        title: [text("ENG-2 Retry webhooks with backoff")],
        description: [text("Platform squad")],
        trailing: [badge({ label: "Medium" })],
      }),
    ]),
  ];

  const LONG = [
    node("uiItemList", {}, [
      item({
        leading: [status("failure")],
        title: [text("An item title that keeps going so it wraps across lines in a narrow block")],
        description: [
          text(
            "A description long enough to clamp after three lines and offer Show more. It mentions the customer, the reproduction steps, the suspected root cause, and the follow-up owner, so it never fits in a narrow block.",
          ),
        ],
        trailing: [badge({ label: "P1", tone: "danger" })],
      }),
    ]),
  ];

  const MANY = [
    node(
      "uiItemList",
      {},
      Array.makeBy(40, (index) =>
        item({
          title: [text(`ENG-${index + 1} Follow-up from the incident review`)],
          trailing: [text(`${index + 1}d`)],
        }),
      ),
    ),
  ];
</script>

<Story name="Populated" args={{ content: POPULATED }} />
<Story name="Many items" args={{ content: MANY }} />
<Story name="Linked items at 560" args={{ content: LINKED }} />
<Story name="Linked items at 320" args={{ content: LINKED, width: "narrow" }} />
<Story name="Long text" args={{ content: LONG, width: "narrow" }} />
<Story name="Long text at 560" args={{ content: LONG }} />
<Story name="Dark" args={{ content: [...POPULATED, ...LINKED], theme: "dark" }} />
