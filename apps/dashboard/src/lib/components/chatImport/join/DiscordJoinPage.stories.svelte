<script module lang="ts">
  import type { DiscordJoinPreview } from "./types";
  import { DbError, UnpaidError } from "@reintersect/backend/client";
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { Effect } from "effect";
  import { expect, userEvent, within } from "storybook/test";
  import DiscordJoinStory from "./DiscordJoinStory.svelte";
  import {
    joinNotFound,
    STORY_MEMBER_NO_DISCORD,
    storyInvite,
    storyJoinPage,
    storyMatch,
    storyMemberMatch,
  } from "./joinStoryFixtures";

  const { Story } = defineMeta({
    title: "Dashboard/Discord import/Join page",
    parameters: { layout: "fullscreen", ...storyJoinPage() },
  });

  const PHONE = { viewport: { value: "mobile1", isRotated: false } };

  const INVITE = storyInvite();

  const signedOut = { GetDiscordJoin: () => Effect.succeed(INVITE) };

  const signedInWith = (preview: DiscordJoinPreview) => ({
    GetDiscordJoin: () => Effect.succeed(INVITE),
    GetDiscordJoinPreview: () => Effect.succeed(preview),
  });

  const clickButton =
    (name: string) =>
    async ({ canvasElement }: { canvasElement: HTMLElement }) => {
      await userEvent.click(await within(canvasElement).findByRole("button", { name }));
    };

  const clickJoin = clickButton("Join Acme");

  const clickBringOver = clickButton("Bring my messages over");

  const MEMBER_WAITING = storyMemberMatch({ circles: 3, messages: 214, avatar: true });
</script>

<Story name="Before sign-in" asChild>
  <DiscordJoinStory handlers={signedOut} />
</Story>

<Story name="Before sign-in without logos" asChild>
  <DiscordJoinStory
    handlers={{ GetDiscordJoin: () => Effect.succeed(storyInvite({ logos: false })) }}
  />
</Story>

<Story name="Before sign-in on phone" asChild globals={PHONE}>
  <DiscordJoinStory handlers={signedOut} />
</Story>

<Story name="Loading" asChild>
  <DiscordJoinStory handlers={{ GetDiscordJoin: () => Effect.never }} />
</Story>

<Story name="Link not found" asChild>
  <DiscordJoinStory handlers={{ GetDiscordJoin: joinNotFound }} />
</Story>

<Story name="Link off" asChild>
  <DiscordJoinStory
    handlers={{ GetDiscordJoin: () => Effect.succeed(storyInvite({ active: false })) }}
  />
</Story>

<Story
  name="Not on the list yet after Discord"
  asChild
  parameters={storyJoinPage("waitlist_required")}
>
  <DiscordJoinStory handlers={signedOut} />
</Story>

<Story
  name="Unverified Discord email"
  asChild
  parameters={storyJoinPage("unverified_discord_email")}
>
  <DiscordJoinStory handlers={signedOut} />
</Story>

<Story name="Account not linked" asChild parameters={storyJoinPage("account_not_linked")}>
  <DiscordJoinStory handlers={signedOut} />
</Story>

<Story name="Discord sign-in failed" asChild parameters={storyJoinPage("access_denied")}>
  <DiscordJoinStory handlers={signedOut} />
</Story>

<Story name="Signed in without Discord" asChild>
  <DiscordJoinStory signedIn handlers={signedInWith({ _tag: "noDiscordAccount" })} />
</Story>

<Story
  name="Discord email does not match"
  asChild
  parameters={storyJoinPage("email_doesn't_match")}
>
  <DiscordJoinStory signedIn handlers={signedInWith({ _tag: "noDiscordAccount" })} />
</Story>

<Story
  name="Discord linked to another account"
  asChild
  parameters={storyJoinPage("account_already_linked_to_different_user")}
>
  <DiscordJoinStory signedIn handlers={signedInWith({ _tag: "noDiscordAccount" })} />
</Story>

<Story name="Match with no circles" asChild>
  <DiscordJoinStory signedIn handlers={signedInWith(storyMatch({ circles: 0, messages: 214 }))} />
</Story>

<Story name="Match with some circles" asChild>
  <DiscordJoinStory
    signedIn
    handlers={signedInWith(storyMatch({ circles: 3, messages: 214, avatar: true }))}
  />
</Story>

<Story name="Match with many circles" asChild>
  <DiscordJoinStory signedIn handlers={signedInWith(storyMatch({ circles: 15, messages: 1204 }))} />
</Story>

<Story name="Match with nothing waiting" asChild>
  <DiscordJoinStory signedIn handlers={signedInWith(storyMatch({ circles: 0, messages: 0 }))} />
</Story>

<Story name="Match on phone" asChild globals={PHONE}>
  <DiscordJoinStory
    signedIn
    handlers={signedInWith(storyMatch({ circles: 15, messages: 1204, avatar: true }))}
  />
</Story>

<Story name="Claiming" asChild play={clickJoin}>
  <DiscordJoinStory
    signedIn
    handlers={{
      ...signedInWith(storyMatch({ circles: 3, messages: 214 })),
      ClaimDiscordJoin: () => Effect.never,
    }}
  />
</Story>

<Story
  name="Claim failure"
  asChild
  play={async (context) => {
    await clickJoin(context);
    await expect(await within(context.canvasElement).findByRole("alert")).toBeVisible();
  }}
>
  <DiscordJoinStory
    signedIn
    handlers={{
      ...signedInWith(storyMatch({ circles: 3, messages: 214 })),
      ClaimDiscordJoin: () => Effect.fail(new UnpaidError({ message: "unpaid" })),
    }}
  />
</Story>

<Story name="Not on the list" asChild>
  <DiscordJoinStory signedIn handlers={signedInWith({ _tag: "notOnList", adminName: "Maya" })} />
</Story>

<Story name="Already a member" asChild>
  <DiscordJoinStory
    signedIn
    handlers={signedInWith({ _tag: "alreadyMember", organizationId: "org-acme", slug: "acme" })}
  />
</Story>

<Story name="Member without Discord" asChild>
  <DiscordJoinStory signedIn handlers={signedInWith(STORY_MEMBER_NO_DISCORD)} />
</Story>

<Story name="Member without Discord on phone" asChild globals={PHONE}>
  <DiscordJoinStory signedIn handlers={signedInWith(STORY_MEMBER_NO_DISCORD)} />
</Story>

<Story name="Member linking Discord" asChild play={clickButton("Link Discord")}>
  <DiscordJoinStory signedIn handlers={signedInWith(STORY_MEMBER_NO_DISCORD)} />
</Story>

<Story
  name="Member whose Discord is on another account"
  asChild
  parameters={storyJoinPage("account_already_linked_to_different_user")}
>
  <DiscordJoinStory signedIn handlers={signedInWith(STORY_MEMBER_NO_DISCORD)} />
</Story>

<Story name="Member with messages waiting" asChild>
  <DiscordJoinStory signedIn handlers={signedInWith(MEMBER_WAITING)} />
</Story>

<Story name="Member with messages waiting on phone" asChild globals={PHONE}>
  <DiscordJoinStory
    signedIn
    handlers={signedInWith(storyMemberMatch({ circles: 15, messages: 1204, avatar: true }))}
  />
</Story>

<Story name="Member with nothing waiting" asChild>
  <DiscordJoinStory
    signedIn
    handlers={signedInWith(storyMemberMatch({ circles: 0, messages: 0 }))}
  />
</Story>

<Story name="Member heading in with nothing waiting" asChild play={clickButton("Go to Acme")}>
  <DiscordJoinStory
    signedIn
    handlers={{
      ...signedInWith(storyMemberMatch({ circles: 0, messages: 0 })),
      ClaimDiscordJoin: () => Effect.never,
    }}
  />
</Story>

<Story name="Member bringing messages over" asChild play={clickBringOver}>
  <DiscordJoinStory
    signedIn
    handlers={{ ...signedInWith(MEMBER_WAITING), ClaimDiscordJoin: () => Effect.never }}
  />
</Story>

<Story
  name="Member claim failure"
  asChild
  play={async (context) => {
    await clickBringOver(context);
    await expect(await within(context.canvasElement).findByRole("alert")).toBeVisible();
  }}
>
  <DiscordJoinStory
    signedIn
    handlers={{
      ...signedInWith(MEMBER_WAITING),
      ClaimDiscordJoin: () => Effect.fail(new DbError({ message: "claim failed" })),
    }}
  />
</Story>
