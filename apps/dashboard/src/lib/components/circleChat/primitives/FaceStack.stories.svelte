<script module lang="ts">
  import type { PanePerson } from "$lib/components/circleChat/pane/paneRows";
  import type { ChatAuthor } from "$lib/components/circleChat/types";
  import { cn } from "@reintersect/ui/utils";
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import ConversationPeople from "$lib/components/circleChat/board/ConversationPeople.svelte";
  import PanePeople from "$lib/components/circleChat/pane/PanePeople.svelte";
  import RowAvatar from "$lib/components/ui/RowAvatar.svelte";
  import FaceStack from "./FaceStack.svelte";
  import PrimitiveStoryFrame, { type StoryTheme } from "./PrimitiveStoryFrame.svelte";
  import { ADA, KAI, MIRA, member, THEO } from "./primitiveStoryFixtures";

  const { Story } = defineMeta({
    title: "Dashboard/Circle chat/Primitives/Face stack",
    component: FaceStack,
    parameters: { layout: "fullscreen" },
  });

  const PHONE = { viewport: { value: "mobile1", isRotated: false } };

  const AGENT: ChatAuthor = {
    actorId: "actor-reintersect",
    name: "Reintersect",
    shortName: "Reintersect",
    isViewer: false,
    identity: {
      kind: "agent",
      id: "actor-reintersect",
      name: "Reintersect",
      subtitle: null,
      avatarId: "actor-reintersect",
      href: undefined,
    },
  };

  const CROWD: ReadonlyArray<ChatAuthor> = [
    THEO,
    ADA,
    AGENT,
    KAI,
    MIRA,
    ...["Juno Park", "Sol Reyes", "Ines Moreau", "Priya Nair", "Omar Haddad", "Lena Vogel"].map(
      (name, index) => member(`crowd-${index}`, name),
    ),
    ...["Rafa Costa", "Noor Aziz", "Bea Lund", "Tom Ueda"].map((name, index) =>
      member(`extra-${index}`, name),
    ),
  ];

  const COUNTS = [1, 2, 3, 5, 15] as const;

  const HUNDREDS: ReadonlyArray<ChatAuthor> = Array.from({ length: 140 }, (_, index) =>
    member(`hundreds-${index}`, `Guest ${index + 1}`),
  );

  const pane = (author: ChatAuthor, waiting = false): PanePerson => ({
    author,
    waiting,
    started: false,
  });

  const PANE_SETS: ReadonlyArray<{ name: string; people: ReadonlyArray<PanePerson> }> = [
    { name: "Two, one waited on", people: [pane(KAI, true), pane(ADA)] },
    {
      name: "Four, two waited on",
      people: [pane(KAI, true), pane(MIRA, true), pane(ADA), pane(THEO)],
    },
    {
      name: "Seven, the last face waited on",
      people: [
        pane(ADA),
        pane(THEO),
        pane(AGENT),
        pane(KAI, true),
        ...CROWD.slice(5, 8).map((author) => pane(author)),
      ],
    },
    {
      name: "Fifteen, four waited on",
      people: [
        ...CROWD.slice(5, 9).map((author) => pane(author, true)),
        ...CROWD.slice(0, 5).map((author) => pane(author)),
        ...CROWD.slice(9).map((author) => pane(author)),
      ],
    },
  ];

  const MEMBERS = CROWD.filter((author) => author.identity.kind === "member")
    .slice(0, 3)
    .map((author) => ({
      id: author.actorId,
      memberId: author.identity.avatarId,
      user: { name: author.name, image: null },
    }));

  const SURFACES = [
    { name: "Page", class: "bg-background" },
    { name: "Hovered row", class: "bg-muted/40" },
    { name: "Board lane", class: "border border-border bg-card" },
    { name: "Board card", class: "border border-border bg-background dark:bg-muted/70" },
  ];

  const CLOSE_UP = [SURFACES[0], SURFACES[3]];
</script>

{#snippet members()}
  <span class="flex items-center gap-1.5 text-xs font-medium tabular-nums text-muted-foreground">
    <FaceStack faces={MEMBERS} key={(person) => person.id} size="sm">
      {#snippet face(person)}
        <RowAvatar memberId={person.memberId} user={person.user} sizes="20px" class="size-full" />
      {/snippet}
    </FaceStack>
    6
  </span>
{/snippet}

{#snippet sheet(theme: StoryTheme)}
  <PrimitiveStoryFrame {theme} class="gap-8">
    {#each SURFACES as surface (surface.name)}
      <section class="flex flex-col gap-2 px-4">
        <h3 class="text-xs font-medium text-muted-foreground">{surface.name}</h3>
        <div
          class={cn(
            "flex flex-wrap items-center gap-x-8 gap-y-4 rounded-lg px-3 py-3",
            surface.class,
          )}
        >
          {#each COUNTS as count (count)}
            <span class="flex items-center gap-1.5 text-xs text-muted-foreground">
              <ConversationPeople people={CROWD.slice(0, count)} />
              <span class="tabular-nums">2h</span>
            </span>
          {/each}

          <span class="flex items-center gap-1.5 text-xs text-muted-foreground">
            <ConversationPeople people={HUNDREDS} />
            <span class="tabular-nums">2h</span>
          </span>

          {#each PANE_SETS as set (set.name)}
            <PanePeople people={set.people} />
          {/each}

          {@render members()}
        </div>
      </section>
    {/each}

    <section class="flex flex-col gap-2 px-4">
      <h3 class="text-xs font-medium text-muted-foreground">Nobody yet</h3>
      <div
        class="flex h-8 items-center gap-1.5 rounded-lg bg-background px-3 text-xs text-muted-foreground"
      >
        <ConversationPeople people={[]} />
        <PanePeople people={[]} />
        <span class="tabular-nums">2h</span>
      </div>
    </section>
  </PrimitiveStoryFrame>
{/snippet}

{#snippet closeUp(theme: StoryTheme)}
  <PrimitiveStoryFrame {theme} width="main" class="gap-6">
    {#each CLOSE_UP as surface (surface.name)}
      <section class="flex flex-col gap-2 px-4">
        <h3 class="text-xs font-medium text-muted-foreground">{surface.name}</h3>
        <div
          class={cn("flex w-fit flex-col gap-2 rounded-lg px-2 py-2", surface.class)}
          style:zoom={4}
        >
          <span class="flex items-center gap-4">
            <ConversationPeople people={CROWD.slice(0, 2)} />
            <ConversationPeople people={CROWD.slice(0, 5)} />
            <ConversationPeople people={CROWD.slice(0, 15)} />
            {@render members()}
          </span>
          <span class="grid grid-cols-2 justify-items-start gap-2">
            {#each PANE_SETS as set (set.name)}
              <PanePeople people={set.people} />
            {/each}
          </span>
        </div>
      </section>
    {/each}
  </PrimitiveStoryFrame>
{/snippet}

<Story asChild name="Every surface, dark">{@render sheet("dark")}</Story>

<Story asChild name="Every surface, light">{@render sheet("light")}</Story>

<Story asChild name="Phone, dark" globals={PHONE}>{@render sheet("dark")}</Story>

<Story asChild name="Close up, dark">{@render closeUp("dark")}</Story>

<Story asChild name="Close up, light">{@render closeUp("light")}</Story>
