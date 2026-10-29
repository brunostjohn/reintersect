<script module lang="ts">
  import { m } from "@reintersect/copy/messages";
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { expect, spyOn, userEvent, within } from "storybook/test";
  import { AGENT_NOUN_FORMS } from "$lib/preferences/agentNoun.svelte";
  import PublicLinkDialogPlayground from "./PublicLinkDialogPlayground.svelte";

  const PHONE = { viewport: { value: "mobile1", isRotated: false } };

  const body = () => within(document.body);

  const clickButton = (name: string) => async () =>
    userEvent.click(await body().findByRole("button", { name }));

  const clickCopy = (name: string) => async () => {
    spyOn(navigator.clipboard, "writeText").mockResolvedValue(undefined);
    await clickButton(name)();
  };

  const flipSwitch = (label: string) => async () =>
    userEvent.click(await body().findByRole("switch", { name: (name) => name.startsWith(label) }));

  const chooseShape = (label: string) => async () =>
    userEvent.click(await body().findByRole("radio", { name: (name) => name.startsWith(label) }));

  const outcomeChosenByDefault = async () => {
    const outcome = await body().findByTestId("public-link-shape-outcome");
    await expect(outcome).toHaveAttribute("aria-checked", "true");
    await expect(body().getByTestId("public-link-shape-whole")).toHaveAttribute(
      "aria-checked",
      "false",
    );
  };

  const update = async () => {
    await clickButton(m.public_links_dialog_update())();
    await clickButton(m.public_links_dialog_update())();
  };

  const footerReads = (line: string) => async () => {
    const footer = await body().findByText((_, element) =>
      Boolean(element?.tagName === "P" && element.textContent?.includes(line)),
    );

    await expect(footer).toBeVisible();
  };

  const refusedWith = (hint: string) => async () => {
    await expect(await body().findByText(hint)).toBeVisible();
    await expect(body().getByText(m.public_links_dialog_off_title())).toBeVisible();
    await expect(body().queryByRole("button", { name: m.public_links_dialog_create() })).toBeNull();
  };

  const STORY = { kind: "story", title: "Mobile app launch" } as const;

  const STORY_OFF = { ...STORY, status: "off" } as const;

  const { Story } = defineMeta({
    title: "Dashboard/Public links/Public link dialog",
    component: PublicLinkDialogPlayground,
    parameters: { layout: "fullscreen" },
  });
</script>

<Story name="Loading" args={{ status: "loading" }} />

<Story name="Error" args={{ status: "error" }} />

<Story name="Off" args={{ status: "off" }} />

<Story name="Disabled by admin" args={{ status: "disabled" }} />

<Story
  name="Creating"
  args={{ status: "off", settleMs: null }}
  play={clickButton(m.public_links_dialog_create())}
/>

<Story name="Shared post with replies" />

<Story name="Shared post without replies" args={{ includeReplies: false }} />

<Story name="Link copied" play={clickCopy(m.common_actions_copy())} />

<Story name="Embed code copied" play={clickCopy(m.public_links_dialog_embed_copy())} />

<Story name="Stale, 3 new replies" args={{ newSince: 3, sharer: "Ana Kim" }} />

<Story
  name="Update confirm"
  args={{ newSince: 3 }}
  play={clickButton(m.public_links_dialog_update())}
/>

<Story name="Decision, new version" args={{ kind: "decision", decisionChanged: true }} />

<Story name="Chat" args={{ kind: "agentChat", newSince: 2 }} />

<Story
  name="Conversation, no link, outcome only by default"
  args={{ kind: "chatConversation", status: "off" }}
  play={outcomeChosenByDefault}
/>

<Story
  name="Conversation, whole chosen before sharing"
  args={{ kind: "chatConversation", status: "off" }}
  play={chooseShape(m.public_links_dialog_shape_whole())}
/>

<Story
  name="Conversation, whole shared"
  args={{ kind: "chatConversation", shape: "whole", newSince: 5 }}
/>

<Story
  name="Conversation, outcome shared"
  args={{ kind: "chatConversation", shape: "outcome", changedSince: true, sharer: "Ana Kim" }}
/>

<Story
  name="Conversation, whole shared by someone else, no Update"
  args={{ kind: "chatConversation", shape: "whole", sharer: "Ana Kim", newSince: 4 }}
  play={async () => {
    await body().findByTestId("public-link-shape");
    await expect(body().queryByRole("button", { name: m.public_links_dialog_update() })).toBeNull();
  }}
/>

<Story
  name="Conversation, outcome shared by someone else, no shape choice"
  args={{ kind: "chatConversation", shape: "outcome", sharer: "Ana Kim" }}
  play={async () => {
    await body().findByRole("button", { name: m.public_links_dialog_update() });
    await expect(body().queryByTestId("public-link-shape")).toBeNull();
  }}
/>

<Story
  name="Conversation, whole shared by someone else, circle admin"
  args={{ kind: "chatConversation", shape: "whole", sharer: "Ana Kim", circleAdmin: true }}
/>

<Story
  name="Conversation, confirm update of the whole conversation"
  args={{ kind: "chatConversation", shape: "whole", newSince: 4 }}
  play={async () => {
    await clickButton(m.public_links_dialog_update())();
    await expect(
      await body().findByText(m.public_links_confirm_update_whole_count({ count: 4 })),
    ).toBeTruthy();
  }}
/>

<Story
  name="Conversation, confirm outcome only"
  args={{ kind: "chatConversation", shape: "whole" }}
  play={chooseShape(m.public_links_dialog_shape_outcome())}
/>

<Story
  name="Conversation, confirm whole conversation"
  args={{ kind: "chatConversation", shape: "outcome" }}
  play={chooseShape(m.public_links_dialog_shape_whole())}
/>

<Story name="Conversation, loading" args={{ kind: "chatConversation", status: "loading" }} />

<Story name="Conversation, error" args={{ kind: "chatConversation", status: "error" }} />

<Story name="Message, no link" args={{ kind: "chatMessage", status: "off" }} />

<Story name="Message, shared" args={{ kind: "chatMessage", title: "Shipping Thursday works." }} />

<Story
  name="Message, changed since"
  args={{ kind: "chatMessage", title: "Shipping Thursday works.", changedSince: true }}
/>

<Story name="Passport, no link" args={{ kind: "passport", status: "off" }} />

<Story name="Passport, people hidden" args={{ kind: "passport" }} />

<Story
  name="Passport, people shown"
  args={{ kind: "passport", includePeople: true, newSince: 6 }}
/>

<Story
  name="Passport, confirm showing people"
  args={{ kind: "passport" }}
  play={flipSwitch(m.public_links_dialog_people_label())}
/>

<Story
  name="Passport, confirm hiding people"
  args={{ kind: "passport", includePeople: true }}
  play={flipSwitch(m.public_links_dialog_people_label())}
/>

<Story name="Story, no link" args={STORY_OFF} />

<Story
  name="Story, creating"
  args={{ ...STORY_OFF, settleMs: null }}
  play={clickButton(m.public_links_dialog_create())}
/>

<Story name="Story, shared" args={STORY} />

<Story name="Story, circle" args={{ ...STORY, storyAudience: "circle" }} />

<Story
  name="Story, moved on"
  args={{ ...STORY, newSince: 3, sharer: "Ana Kim" }}
  play={footerReads(m.public_links_dialog_story_moved_on({ time: "" }).trim())}
/>

<Story
  name="Story, update confirm"
  args={{ ...STORY, newSince: 3 }}
  play={clickButton(m.public_links_dialog_update())}
/>

<Story
  name="Story, between two people"
  args={{ ...STORY_OFF, storyAudience: "pair" }}
  play={refusedWith(m.public_links_refused_pair_story())}
/>

<Story
  name="Story, not the chat owner"
  args={{ ...STORY_OFF, storyAudience: "agentChat", storyOwnedByOther: true }}
  play={refusedWith(m.public_links_refused_story_owner({ noun: AGENT_NOUN_FORMS.agent.lower }))}
/>

<Story
  name="Story, merged or dismissed"
  args={{ ...STORY_OFF, storyClosed: true }}
  play={refusedWith(m.public_links_refused_story_closed())}
/>

<Story
  name="Story, circle shared with another workspace"
  args={{ ...STORY_OFF, storyAudience: "circle", externalCircle: true }}
  play={refusedWith(m.public_links_refused_story_external())}
/>

<Story name="Story, disabled by admin" args={{ ...STORY, status: "disabled" }} />

<Story name="Story, loading" args={{ ...STORY, status: "loading" }} />

<Story name="Story, error" args={{ ...STORY, status: "error" }} />

<Story name="Updating" args={{ newSince: 3, settleMs: null }} play={update} />

<Story
  name="Long title"
  args={{
    title:
      "Q4 launch review: pricing, onboarding, the partner programme and everything we still owe the design partners before the November freeze",
    sharer: "Maximiliana Alexandrovna Konstantinopoulou-Wetherington",
    newSince: 128,
  }}
/>

<Story name="Phone off" globals={PHONE} args={{ status: "off" }} />

<Story name="Phone error" globals={PHONE} args={{ status: "error" }} />

<Story name="Phone shared" globals={PHONE} />

<Story name="Phone link copied" globals={PHONE} play={clickCopy(m.common_actions_copy())} />

<Story name="Phone stale" globals={PHONE} args={{ newSince: 3, sharer: "Ana Kim" }} />

<Story name="Phone passport" globals={PHONE} args={{ kind: "passport", includePeople: true }} />

<Story name="Phone story" globals={PHONE} args={{ ...STORY, newSince: 3 }} />

<Story
  name="Phone story, between two people"
  globals={PHONE}
  args={{ ...STORY_OFF, storyAudience: "pair" }}
  play={refusedWith(m.public_links_refused_pair_story())}
/>

<Story name="Phone conversation" globals={PHONE} args={{ kind: "chatConversation" }} />

<Story
  name="Phone conversation confirm"
  globals={PHONE}
  args={{ kind: "chatConversation" }}
  play={chooseShape(m.public_links_dialog_shape_whole())}
/>

<Story
  name="Phone passport confirm"
  globals={PHONE}
  args={{ kind: "passport" }}
  play={flipSwitch(m.public_links_dialog_people_label())}
/>

<Story
  name="Phone update confirm"
  globals={PHONE}
  args={{ newSince: 3 }}
  play={clickButton(m.public_links_dialog_update())}
/>
