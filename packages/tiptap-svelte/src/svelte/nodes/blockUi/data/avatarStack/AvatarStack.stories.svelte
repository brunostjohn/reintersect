<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { expect, userEvent, waitFor, within } from "storybook/test";
  import BlockUiStoryHarness from "#svelte/nodes/blockUi/frame/BlockUiStoryHarness.svelte";
  import { block, node } from "#svelte/nodes/blockUi/frame/storyTree.ts";
  import { upgradeKeepsGeometry } from "#svelte/nodes/blockUi/frame/storyUpgrade.ts";

  const { Story } = defineMeta({
    title: "Tiptap/Block UI/Data/Avatar Stack",
    component: BlockUiStoryHarness,
  });

  const NAMES = [
    "Ada Lovelace",
    "Grace Hopper",
    "Katherine Johnson",
    "Alan Turing",
    "Margaret Hamilton",
    "Edsger Dijkstra",
    "Barbara Liskov",
    "Donald Knuth",
    "Frances Allen",
    "Dennis Ritchie",
  ];

  const many = (count: number) =>
    Array.from({ length: count }, (_, index) => ({
      name: `${NAMES[index % NAMES.length]} ${Math.floor(index / NAMES.length) + 1}`,
      ...(index % 3 === 0 ? { href: `https://example.com/people/${index}` } : {}),
    }));

  const FEW = block(
    "A few reviewers",
    node("uiAvatarStack", {
      label: "Reviewers",
      people: [
        { name: "Ada Lovelace", avatarAssetId: "avatar_ada" },
        { name: "Grace Hopper" },
        { name: "Katherine Johnson" },
      ],
    }),
  );

  const SIX = block(
    "Six people show without an overflow button",
    node("uiAvatarStack", { label: "On call this week", people: many(6) }),
  );

  const MANY = block(
    "Fifty attendees behind a +N button",
    node("uiAvatarStack", { label: "Attendees", people: many(50) }),
  );

  const UNLABELLED = block("An unlabelled stack", node("uiAvatarStack", { people: many(8) }));

  const openEveryone = async ({ canvasElement }: { canvasElement: HTMLElement }) => {
    const canvas = within(canvasElement);

    await userEvent.click(canvas.getByRole("button", { name: "Show 45 more people" }));
    const listed = await within(document.body).findByText("Ada Lovelace 5");

    await waitFor(() => expect(listed).toBeVisible());
  };
</script>

<Story name="Few people" args={{ tree: FEW }} />
<Story name="Six people" args={{ tree: SIX }} />
<Story name="Many people" args={{ tree: MANY }} />
<Story name="Many people, everyone listed" args={{ tree: MANY }} play={openEveryone} />
<Story name="Many people, dark" args={{ tree: MANY, theme: "dark" }} />
<Story name="Many people, narrow" args={{ tree: MANY, width: "narrow" }} />
<Story name="Without label" args={{ tree: UNLABELLED }} />
<Story
  name="Many people, static row"
  args={{ tree: MANY, live: false }}
  play={upgradeKeepsGeometry}
/>
