<script module lang="ts">
  import { m } from "@reintersect/copy/messages";
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { expect, userEvent, waitFor, within } from "storybook/test";
  import MemberHoverCardPlayground, {
    STORY_ADA_ID,
    STORY_SELF_ID,
  } from "./MemberHoverCardPlayground.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/Identity/Member hover card",
    component: MemberHoverCardPlayground,
    parameters: { layout: "fullscreen" },
  });

  interface PlayContext {
    canvasElement: HTMLElement;
  }

  const PHONE = { viewport: { value: "mobile1", isRotated: false } };

  const card = () => document.querySelector<HTMLElement>(`[data-member-card="${STORY_ADA_ID}"]`);

  const expectPresence =
    (presence: string) =>
    async ({ canvasElement }: PlayContext) => {
      await expect(canvasElement.querySelector("[data-member-presence]")).toHaveAttribute(
        "data-member-presence",
        presence,
      );
    };

  const expectStatus =
    (kind: string, text: string) =>
    async ({ canvasElement }: PlayContext) => {
      const status = canvasElement.querySelector(`[data-member-status="${kind}"]`);

      await expect(status).not.toBeNull();
      await expect(status).toHaveTextContent(text);
    };

  const expectMessageButton =
    (label: string) =>
    async ({ canvasElement }: PlayContext) => {
      await expect(within(canvasElement).getByRole("link", { name: label })).toBeVisible();
    };

  const opensAfterHover = async ({ canvasElement }: PlayContext) => {
    const canvas = within(canvasElement);
    const name = canvas.getByRole("link", { name: "Ada Lovelace" });

    await expect(name).toHaveAttribute("href", `/people/${STORY_ADA_ID}`);
    await expect(
      canvasElement.querySelector('[data-member-card-story-row="agent"] [data-member-hover-card]'),
    ).toBeNull();

    await userEvent.hover(name);
    await expect(card()).toBeNull();
    await waitFor(() => expect(card()).not.toBeNull(), { timeout: 2000 });
    await expect(
      within(card() ?? document.body).getByRole("link", { name: m.member_card_message() }),
    ).toHaveAttribute("href", `/people/${STORY_ADA_ID}`);

    await userEvent.unhover(name);
    await waitFor(() => expect(card()).toBeNull(), { timeout: 2000 });
  };

  const touchNeverOpens = async ({ canvasElement }: PlayContext) => {
    const name = within(canvasElement).getByRole("link", { name: "Ada Lovelace" });

    name.dispatchEvent(new PointerEvent("pointerenter", { pointerType: "touch" }));
    await new Promise((resolve) => setTimeout(resolve, 1000));
    await expect(card()).toBeNull();
  };

  const showsFullProfile = async ({ canvasElement }: PlayContext) => {
    await expect(canvasElement.querySelector('[data-member-profile="banner"]')).not.toBeNull();
    await expect(canvasElement.querySelector("[data-member-bio]")).not.toBeNull();
    await expect(canvasElement.querySelectorAll("[data-profile-link]")).toHaveLength(3);
    await expect(canvasElement.querySelector('[data-profile-link="github"] svg')).not.toBeNull();
    await expect(canvasElement.querySelector('[data-profile-contact="email"]')).not.toBeNull();
    await expect(
      canvasElement.querySelector('[data-profile-contact-open="phone"]'),
    ).toHaveAttribute("href", "tel:+442079460018");
  };

  const backgroundAlpha = (element: Element) => {
    const match = /rgba\([^)]*,\s*([\d.]+)\)/u.exec(getComputedStyle(element).backgroundColor);

    return match ? Number(match[1]) : 1;
  };

  const chipsAreTranslucent = async ({ canvasElement }: PlayContext) => {
    const chips = [...canvasElement.querySelectorAll("[data-profile-link]")];

    await expect(chips).toHaveLength(5);
    await expect(
      chips.every((chip) => backgroundAlpha(chip) > 0 && backgroundAlpha(chip) < 0.2),
    ).toBe(true);
  };

  const showsStatusBubble = async ({ canvasElement }: PlayContext) => {
    const bubble = canvasElement.querySelector('[data-status-bubble="left"]');

    await expect(bubble).not.toBeNull();
    await expect(bubble).toHaveTextContent("On holiday in Lisbon");
  };

  const hidesUnsharedContact = async ({ canvasElement }: PlayContext) => {
    await expect(canvasElement.querySelector('[data-member-profile="banner"]')).not.toBeNull();
    await expect(canvasElement.querySelector("[data-profile-contact]")).toBeNull();
  };

  const fallsBackToCompact = async ({ canvasElement }: PlayContext) => {
    await waitFor(
      () => expect(canvasElement.querySelector('[data-member-profile="compact"]')).not.toBeNull(),
      { timeout: 5000 },
    );
    await expect(canvasElement.querySelector("[data-member-banner]")).toBeNull();
  };

  const copiesWithACheck = async ({ canvasElement }: PlayContext) => {
    const button = canvasElement.querySelector<HTMLButtonElement>(
      '[data-profile-contact="email"] button',
    );

    await expect(button).not.toBeNull();
    await userEvent.click(button ?? canvasElement);
    await waitFor(() =>
      expect(
        canvasElement.querySelector('[data-profile-contact="email"] .text-green-600'),
      ).not.toBeNull(),
    );
    await expect(document.querySelector("[data-sonner-toast]")).toBeNull();
  };

  const editProfileFromOwnCard = async ({ canvasElement }: PlayContext) => {
    await expect(
      within(canvasElement).getByRole("link", { name: m.member_card_edit_profile() }),
    ).toHaveAttribute("href", "/settings/profile#profile-card");
  };

  const selfLinksToNotes = async ({ canvasElement }: PlayContext) => {
    await expect(within(canvasElement).getAllByRole("link").at(0)).toHaveAttribute(
      "href",
      `/people/${STORY_SELF_ID}`,
    );
  };
</script>

<Story name="Loading" args={{ scenario: "loading", theme: "dark" }} />

<Story
  name="Online, dark"
  args={{ scenario: "online", theme: "dark" }}
  play={expectPresence("online")}
/>

<Story
  name="Online, light"
  args={{ scenario: "online", theme: "light" }}
  play={expectPresence("online")}
/>

<Story name="Idle" args={{ scenario: "idle", theme: "dark" }} play={expectPresence("idle")} />

<Story
  name="Do not disturb"
  args={{ scenario: "dnd", theme: "dark" }}
  play={expectPresence("dnd")}
/>

<Story
  name="Offline"
  args={{ scenario: "offline", theme: "light" }}
  play={expectPresence("offline")}
/>

<Story
  name="In a meeting"
  args={{ scenario: "inMeeting", theme: "dark" }}
  play={expectStatus("inMeeting", m.member_status_in_meeting())}
/>

<Story
  name="Custom status with expiry, dark"
  args={{ scenario: "customStatus", theme: "dark" }}
  play={expectStatus("custom", "On holiday in Lisbon")}
/>

<Story
  name="Custom status with expiry, light"
  args={{ scenario: "customStatus", theme: "light" }}
/>

<Story name="Long name and subtitle" args={{ scenario: "longText", theme: "dark" }} />

<Story
  name="Yourself"
  args={{ scenario: "self", theme: "dark" }}
  play={expectMessageButton(m.member_card_edit_profile())}
/>

<Story
  name="Banner, bio, links and contact, dark"
  args={{ scenario: "online", theme: "dark", banner: "violet", bio: "short", links: 3, contact: true }}
  play={showsFullProfile}
/>

<Story
  name="Banner, bio, links and contact, light"
  args={{ scenario: "online", theme: "light", banner: "violet", bio: "short", links: 3, contact: true }}
  play={showsFullProfile}
/>

<Story
  name="Banner with a status bubble"
  args={{ scenario: "customStatus", theme: "dark", banner: "teal", bio: "short", links: 2 }}
  play={showsStatusBubble}
/>

<Story
  name="Banner while in a meeting, light"
  args={{ scenario: "inMeeting", theme: "light", banner: "sunset", links: 1 }}
  play={expectStatus("inMeeting", m.member_status_in_meeting())}
/>

<Story
  name="Banner, do not disturb"
  args={{ scenario: "dnd", theme: "dark", banner: "teal", bio: "short" }}
  play={expectPresence("dnd")}
/>

<Story
  name="Long bio and five links"
  args={{ scenario: "longText", theme: "dark", banner: "sunset", bio: "long", links: 5, contact: true }}
/>

<Story
  name="Long bio and five links, light"
  args={{ scenario: "longText", theme: "light", banner: "violet", bio: "long", links: 5 }}
/>

<Story
  name="Link chips on a sunset banner, light"
  args={{ scenario: "online", theme: "light", banner: "sunset", bio: "short", links: 5, contact: true }}
  play={chipsAreTranslucent}
/>

<Story
  name="Link chips on a teal banner, dark"
  args={{ scenario: "online", theme: "dark", banner: "teal", bio: "short", links: 5, contact: true }}
  play={chipsAreTranslucent}
/>

<Story
  name="Link chips without a banner, light"
  args={{ scenario: "online", theme: "light", bio: "short", links: 5, contact: true }}
  play={chipsAreTranslucent}
/>

<Story
  name="Contact not shared"
  args={{ scenario: "online", theme: "dark", banner: "violet", bio: "short", links: 2 }}
  play={hidesUnsharedContact}
/>

<Story
  name="Copy an email"
  args={{ scenario: "online", theme: "dark", banner: "teal", contact: true }}
  play={copiesWithACheck}
/>

<Story
  name="No banner, with a profile"
  args={{ scenario: "customStatus", theme: "dark", bio: "short", links: 3, contact: true }}
/>

<Story
  name="No banner, with a profile, light"
  args={{ scenario: "customStatus", theme: "light", bio: "long", links: 5, contact: true }}
/>

<Story
  name="Banner fails to load"
  args={{ scenario: "online", theme: "dark", banner: "broken", bio: "short", links: 2 }}
  play={fallsBackToCompact}
/>

<Story
  name="Seen from a connected workspace"
  args={{ scenario: "customStatus", theme: "dark", profileState: "hidden" }}
  play={fallsBackToCompact}
/>

<Story
  name="Profile still loading"
  args={{ scenario: "online", theme: "dark", profileState: "loading" }}
/>

<Story
  name="Profile failed to load"
  args={{ scenario: "online", theme: "dark", profileState: "failed" }}
  play={fallsBackToCompact}
/>

<Story
  name="Your own card with a banner"
  args={{ scenario: "self", theme: "dark", banner: "violet", bio: "short", links: 2, contact: true }}
  play={editProfileFromOwnCard}
/>

<Story
  name="Banner card at phone width"
  args={{ scenario: "customStatus", theme: "light", banner: "teal", bio: "short", links: 3, contact: true }}
  globals={PHONE}
/>

<Story
  name="Hover a name in chat, with a banner"
  args={{ scenario: "online", mode: "row", theme: "dark", banner: "violet", bio: "short", links: 2 }}
/>

<Story
  name="On a phone, a tap never opens a card"
  args={{ scenario: "customStatus", mode: "row", theme: "dark" }}
  globals={PHONE}
  play={touchNeverOpens}
/>

<Story
  name="Card at phone width"
  args={{ scenario: "customStatus", theme: "light" }}
  globals={PHONE}
  play={expectMessageButton(m.member_card_message())}
/>

<Story
  name="Hover a name in chat"
  args={{ scenario: "customStatus", mode: "row", theme: "dark" }}
  play={opensAfterHover}
/>

<Story
  name="Hover a name in chat, light"
  args={{ scenario: "online", mode: "row", theme: "light" }}
/>

<Story
  name="Your own name in chat"
  args={{ scenario: "self", mode: "row", theme: "dark" }}
  play={selfLinksToNotes}
/>
