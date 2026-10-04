<script module lang="ts">
  import type { DiscordPersonStatus } from "./types";
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import DiscordPersonRow from "./DiscordPersonRow.svelte";
  import { discordPerson } from "./discordPeopleStoryFixtures";

  const { Story } = defineMeta({
    title: "Dashboard/Discord import/Person row",
    component: DiscordPersonRow,
  });

  interface RowCase {
    readonly status: DiscordPersonStatus;
    readonly email: string;
    readonly checked: boolean;
    readonly person: ReturnType<typeof discordPerson>;
  }

  const CAN_JOIN: RowCase = {
    status: "canJoin",
    email: "",
    checked: true,
    person: discordPerson({ id: "alan", displayName: "Alan Turing" }),
  };

  const CASES: readonly RowCase[] = [
    {
      status: "alreadyHere",
      email: "",
      checked: false,
      person: discordPerson({ id: "ada", displayName: "Ada Lovelace", matchedMemberId: "m-ada" }),
    },
    CAN_JOIN,
    {
      status: "emailed",
      email: "grace@hopper.dev",
      checked: true,
      person: discordPerson({ id: "grace", displayName: "Grace Hopper" }),
    },
    {
      status: "failed",
      email: "katherine@nasa",
      checked: true,
      person: discordPerson({ id: "katherine", displayName: "Katherine Johnson" }),
    },
    {
      status: "notComing",
      email: "",
      checked: false,
      person: discordPerson({
        id: "linus",
        displayName: "Linus Park with a remarkably long display name",
        username: "linus.park.the.longest.handle",
      }),
    },
  ];

  const MATCHED_BY_ADMIN = discordPerson({ id: "alan", displayName: "Alan Turing" });

  const LONG_MATCHED = discordPerson({
    id: "katherine",
    displayName: "Katherine Johnson",
    matchedMemberId: "m-katherine",
  });

  const AUTO_MATCHED = discordPerson({
    id: "ada",
    displayName: "Ada Lovelace",
    matchedMemberId: "m-ada",
  });

  interface StoryMember {
    readonly id: string;
    readonly name: string;
    readonly email: string;
  }

  const suggestionFor = ({ id, name, email }: StoryMember) => ({
    member: { personId: "story", memberId: id, name, email, imageUrl: null },
    onAccept: () => undefined,
    onReject: () => undefined,
  });

  const SUGGESTED_ALAN = discordPerson({ id: "alan", displayName: "Alan Turing" });

  const SUGGESTED_LINUS = discordPerson({
    id: "linus",
    displayName: "[TTV] linus ✦",
    username: "linuxlinus",
  });

  const SUGGESTED_LONG = discordPerson({
    id: "katherine",
    displayName: "Katherine Johnson of the West Area Computers",
    username: "kj.westarea.1953",
  });

  const ALAN_SUGGESTION = suggestionFor({
    id: "m-alan",
    name: "Alan Turing",
    email: "alan@hopperlabs.dev",
  });

  const selectionOf = ({ person, status, checked }: RowCase) =>
    status === "alreadyHere"
      ? undefined
      : {
          id: `story-${person.id}`,
          checked,
          disabled: false,
          label: person.displayName,
          onToggle: () => undefined,
        };
</script>

{#snippet rows(editable: boolean)}
  <ul class="divide-y divide-border/50">
    {#each CASES as row (row.person.id)}
      <li>
        <DiscordPersonRow
          person={row.person}
          status={row.status}
          email={row.email}
          {editable}
          selection={editable ? selectionOf(row) : undefined}
          onMenu={editable && row.status !== "alreadyHere" ? () => undefined : undefined}
        />
      </li>
    {/each}
  </ul>
{/snippet}

<Story asChild name="Statuses">
  <div class="@container/people w-[600px] rounded-xl border border-border/70">
    {@render rows(true)}
  </div>
</Story>

<Story asChild name="Menu trigger pressed">
  <div class="@container/people w-[600px] rounded-xl border border-border/70">
    <DiscordPersonRow
      person={CAN_JOIN.person}
      status={CAN_JOIN.status}
      email={CAN_JOIN.email}
      editable
      selection={selectionOf(CAN_JOIN)}
      menuOpen
      onMenu={() => undefined}
    />
  </div>
</Story>

<Story asChild name="Reviewing">
  <div class="@container/people w-[600px] rounded-xl border border-border/70">
    {@render rows(false)}
  </div>
</Story>

<Story asChild name="Phone width">
  <div class="@container/people w-[343px] rounded-xl border border-border/70">
    {@render rows(true)}
  </div>
</Story>

<Story asChild name="Phone reviewing">
  <div class="@container/people w-[343px] rounded-xl border border-border/70">
    {@render rows(false)}
  </div>
</Story>

{#snippet matchedRows()}
  <ul class="divide-y divide-border/50">
    <li>
      <DiscordPersonRow
        person={AUTO_MATCHED}
        status="alreadyHere"
        email=""
        memberName="Ada Lovelace"
        editable
      />
    </li>
    <li>
      <DiscordPersonRow
        person={MATCHED_BY_ADMIN}
        status="alreadyHere"
        email=""
        memberName="Alan Mathison Turing"
        editable
        onMenu={() => undefined}
      />
    </li>
    <li>
      <DiscordPersonRow
        person={LONG_MATCHED}
        status="alreadyHere"
        email=""
        memberName="Katherine Coleman Goble Johnson of Flight Research"
        editable
      />
    </li>
  </ul>
{/snippet}

<Story asChild name="Matched by admin">
  <div class="@container/people w-[600px] rounded-xl border border-border/70">
    <DiscordPersonRow
      person={MATCHED_BY_ADMIN}
      status="alreadyHere"
      email=""
      memberName="Alan Mathison Turing"
      editable
      onMenu={() => undefined}
    />
  </div>
</Story>

<Story asChild name="Matched by admin menu trigger pressed">
  <div class="@container/people w-[600px] rounded-xl border border-border/70">
    <DiscordPersonRow
      person={MATCHED_BY_ADMIN}
      status="alreadyHere"
      email=""
      memberName="Alan Mathison Turing"
      editable
      menuOpen
      onMenu={() => undefined}
    />
  </div>
</Story>

<Story asChild name="Auto-matched">
  <div class="@container/people w-[600px] rounded-xl border border-border/70">
    <DiscordPersonRow
      person={AUTO_MATCHED}
      status="alreadyHere"
      email=""
      memberName="Ada Lovelace"
      editable
    />
  </div>
</Story>

<Story asChild name="Matched rows">
  <div class="@container/people w-[600px] rounded-xl border border-border/70">
    {@render matchedRows()}
  </div>
</Story>

<Story asChild name="Phone matched rows">
  <div class="@container/people w-[343px] rounded-xl border border-border/70">
    {@render matchedRows()}
  </div>
</Story>

{#snippet suggestionRows()}
  <ul class="divide-y divide-border/50">
    <li>
      <DiscordPersonRow
        person={SUGGESTED_ALAN}
        status="canJoin"
        email=""
        editable
        selection={selectionOf({ ...CAN_JOIN, person: SUGGESTED_ALAN })}
        suggestion={ALAN_SUGGESTION}
        onMenu={() => undefined}
      />
    </li>
    <li>
      <DiscordPersonRow
        person={SUGGESTED_LINUS}
        status="alreadyHere"
        email=""
        memberName="Linus Park"
        editable
        onMenu={() => undefined}
      />
    </li>
    <li>
      <DiscordPersonRow
        person={SUGGESTED_LONG}
        status="notComing"
        email=""
        editable
        selection={selectionOf({ ...CAN_JOIN, checked: false, person: SUGGESTED_LONG })}
        suggestion={suggestionFor({
          id: "m-katherine",
          name: "Katherine Coleman Goble Johnson",
          email: "katherine.coleman.goble.johnson@hopperlabs.dev",
        })}
        onMenu={() => undefined}
      />
    </li>
  </ul>
{/snippet}

<Story asChild name="Suggestion">
  <div class="@container/people w-[600px] rounded-xl border border-border/70">
    <DiscordPersonRow
      person={SUGGESTED_ALAN}
      status="canJoin"
      email=""
      editable
      selection={selectionOf({ ...CAN_JOIN, person: SUGGESTED_ALAN })}
      suggestion={ALAN_SUGGESTION}
      onMenu={() => undefined}
    />
  </div>
</Story>

<Story asChild name="Suggestion rows">
  <div class="@container/people w-[600px] rounded-xl border border-border/70">
    {@render suggestionRows()}
  </div>
</Story>

<Story asChild name="Phone suggestion rows">
  <div class="@container/people w-[343px] rounded-xl border border-border/70">
    {@render suggestionRows()}
  </div>
</Story>
