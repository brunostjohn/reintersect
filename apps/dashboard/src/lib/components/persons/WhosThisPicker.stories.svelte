<script module lang="ts">
  import { m } from "@reintersect/copy/messages";
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { expect, userEvent, waitFor, within } from "storybook/test";
  import { STORY_MEMBER_CANDIDATES } from "$lib/components/circleChat/tray/voiceMemoStoryFixtures";
  import WhosThisPickerPlayground from "./WhosThisPickerPlayground.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/People/Who's this picker",
    component: WhosThisPickerPlayground,
    parameters: { layout: "fullscreen" },
  });

  const PHONE = { viewport: { value: "mobile1", isRotated: false } };

  const dialog = () =>
    waitFor(() => {
      const element = document.querySelector<HTMLElement>("[role=dialog]");

      expect(element).not.toBeNull();

      return element ?? document.body;
    });

  const newPerson = async () => {
    const picker = within(await dialog());

    await userEvent.click(await picker.findByText(/new person/i));
    await waitFor(() => expect(document.querySelector("form")).not.toBeNull());
  };

  const narrowsTheCrowd = async () => {
    const picker = within(await dialog());

    await expect(await picker.findByText(m.voice_memos_picker_more())).toBeVisible();
    await expect(picker.queryByText("Guest 26")).toBeNull();
    await userEvent.type(picker.getByPlaceholderText(m.voice_memos_picker_search()), "Guest 7");
    await waitFor(() => expect(picker.queryByText(m.voice_memos_picker_more())).toBeNull());
    await expect(picker.getByText("Guest 79")).toBeVisible();
  };

  const waitsForMembers = async () => {
    const picker = within(await dialog());

    await waitFor(() => expect(picker.getByRole("status")).toBeInTheDocument());
    expect(picker.queryByText(m.voice_memos_picker_externals())).toBeNull();
    expect(picker.queryByText("Sam Lee")).toBeNull();
  };

  const namedMeanwhile = async () => {
    const picker = within(await dialog());

    await waitFor(() =>
      expect(
        picker.getByText(
          m.voice_memos_named_meanwhile({ name: STORY_MEMBER_CANDIDATES[1]?.name ?? "" }),
        ),
      ).toBeVisible(),
    );
  };

  const pickSam = async () => {
    const picker = within(await dialog());

    await userEvent.click(await picker.findByText("Sam Lee"));
    await waitFor(() => expect(document.querySelector("[role=alert]")).not.toBeNull());
  };
</script>

<Story name="Members and external people, dark" args={{ theme: "dark" }} />

<Story name="Members and external people, light" args={{ theme: "light" }} />

<Story
  name="A big circle shows the first people and narrows as you type, dark"
  args={{ scenario: "crowd", theme: "dark" }}
  play={narrowsTheCrowd}
/>

<Story name="Loading, dark" args={{ scenario: "loading", theme: "dark" }} />

<Story
  name="Outside people arrive before members, so it waits for both, dark"
  args={{ scenario: "membersLate", theme: "dark" }}
  play={waitsForMembers}
/>

<Story
  name="Someone named the voice while you were choosing, dark"
  args={{ theme: "dark", namedMeanwhile: true }}
  play={namedMeanwhile}
/>

<Story
  name="Someone named the voice while you were choosing, light"
  args={{ theme: "light", namedMeanwhile: true }}
/>

<Story name="Nobody to suggest, dark" args={{ scenario: "empty", theme: "dark" }} />

<Story name="New person, dark" args={{ theme: "dark" }} play={newPerson} />

<Story
  name="Someone already named this voice, dark"
  args={{ theme: "dark", rejection: "named" }}
  play={pickSam}
/>

<Story
  name="Couldn't name the voice, dark"
  args={{ theme: "dark", rejection: "failed" }}
  play={pickSam}
/>

<Story name="Phone drawer, dark" args={{ theme: "dark" }} globals={PHONE} />
