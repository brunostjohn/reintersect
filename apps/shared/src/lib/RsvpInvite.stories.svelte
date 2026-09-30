<script module lang="ts">
  import type { RsvpCalendarLinks, RsvpInvite } from "$lib/rsvp";
  import { m } from "@reintersect/copy/messages";
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { userEvent, within } from "storybook/test";
  import { firstLetter, paletteColor, personInitials } from "$lib/initials";
  import { rsvpTitle } from "$lib/rsvp";
  import RsvpInvitePlayground from "./RsvpInvitePlayground.svelte";

  const WORKSPACE = "Acme";

  const INVITER = "Ada Lovelace";

  const JOIN_URL = "https://app.reintersect.com/call/story-join?invite=story-invite";

  const CALENDAR: RsvpCalendarLinks = {
    ics: "https://shared.reintersect.com/rsvp/story-invite/invite.ics",
    google:
      "https://calendar.google.com/calendar/render?action=TEMPLATE&text=Launch%20review%20with%20Lumen",
  };

  const OPEN_INVITE: RsvpInvite = {
    title: "Launch review with Lumen",
    workspaceName: WORKSPACE,
    logo: {
      src: null,
      srcset: undefined,
      initial: firstLetter(WORKSPACE),
      color: paletteColor(WORKSPACE),
    },
    inviter: {
      id: "story-inviter",
      name: INVITER,
      initials: personInitials(INVITER),
      src: null,
      srcset: undefined,
    },
    scheduledFor: Date.UTC(2026, 9, 6, 15, 0),
    answer: null,
    closed: null,
  };

  const invite = (overrides: Partial<RsvpInvite>) => ({ ...OPEN_INVITE, ...overrides });

  interface PlayContext {
    readonly canvasElement: HTMLElement;
  }

  const openCalendar = async ({ canvasElement }: PlayContext) => {
    await userEvent.click(
      within(canvasElement).getByRole("button", { name: m.calls_rsvp_calendar_add() }),
    );
    await within(canvasElement.ownerDocument.body).findByRole("menu");
  };

  const { Story } = defineMeta({
    title: "Share/RSVP",
    component: RsvpInvitePlayground,
    parameters: { layout: "fullscreen" },
    args: { invite: OPEN_INVITE, joinUrl: JOIN_URL, calendar: CALENDAR },
  });

  const PHONE = { viewport: { value: "mobile1", isRotated: false } };
  const LIGHT = { darkMode: { current: "light" } };
</script>

<Story name="Open" />

<Story
  name="Open without a time"
  args={{ invite: invite({ scheduledFor: null }), calendar: null }}
/>

<Story
  name="Call with no title"
  args={{ invite: invite({ title: rsvpTitle({ title: null, workspaceName: WORKSPACE }) }) }}
/>

<Story
  name="Long workspace name"
  args={{ invite: invite({ workspaceName: "Northwind Traders International Holdings" }) }}
/>

<Story name="Saving" args={{ pending: "going" }} />

<Story name="Going" args={{ invite: invite({ answer: "going" }) }} />

<Story name="Maybe" args={{ invite: invite({ answer: "maybe" }) }} />

<Story name="Can't" args={{ invite: invite({ answer: "declined" }) }} />

<Story name="Couldn't save" args={{ failed: true }} />

<Story name="Add to calendar open" play={openCalendar} />

<Story
  name="Going, add to calendar open"
  args={{ invite: invite({ answer: "going" }) }}
  play={openCalendar}
/>

<Story name="Light mode, add to calendar open" parameters={LIGHT} play={openCalendar} />

<Story name="Phone, add to calendar open" globals={PHONE} play={openCalendar} />

<Story name="Live" args={{ invite: invite({ closed: "live" }) }} />

<Story name="Ended" args={{ invite: invite({ closed: "ended" }) }} />

<Story name="Cancelled" args={{ invite: invite({ closed: "cancelled" }) }} />

<Story name="Light mode" parameters={LIGHT} />

<Story name="Phone" globals={PHONE} />

<Story name="Phone, going" globals={PHONE} args={{ invite: invite({ answer: "going" }) }} />
