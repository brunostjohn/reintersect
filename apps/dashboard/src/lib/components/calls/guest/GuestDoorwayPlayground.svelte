<script lang="ts">
  import type { GuestDoorStatus } from "$lib/components/calls/guestRoute.svelte";
  import type { DoorwayPerson } from "$lib/components/calls/preview/types";
  import type { GuestEntryDetails } from "./types";
  import { untrack } from "svelte";
  import { provideCallNoun } from "$lib/components/calls/callNoun.svelte";
  import { STORY_PEOPLE, storyMedia } from "$lib/components/calls/preview/storyStream";
  import CallStoryFrame from "$lib/components/calls/stories/CallStoryFrame.svelte";
  import { STORY_GUEST_META, STORY_NOW } from "$lib/components/calls/stories/fixtures";
  import GuestDoorway from "./GuestDoorway.svelte";
  import { NO_DETAILS } from "./guestStoryFrame";

  interface Props {
    status?: GuestDoorStatus;
    details?: GuestEntryDetails;
    people?: readonly DoorwayPerson[];
    callTitle?: string | null;
    scheduledFor?: number | null;
    waitingSince?: number | null;
    error?: string | null;
    joinFailed?: boolean;
  }

  const {
    status: initialStatus = "entry",
    details = NO_DETAILS,
    people = STORY_PEOPLE.slice(0, 2),
    callTitle = null,
    scheduledFor = null,
    waitingSince = null,
    error = null,
    joinFailed = false,
  }: Props = $props();

  provideCallNoun(() => "meeting");

  const STEP_MS = 1500;
  const media = storyMedia({ speakerSelect: false });
  const noop = () => undefined;

  let status = $state<GuestDoorStatus>(untrack(() => initialStatus));
  let failed = $state(untrack(() => joinFailed));

  const join = () => {
    failed = false;
    status = initialStatus === "entry" ? "entering" : "joining";
    setTimeout(() => (status = "joining"), STEP_MS);
    setTimeout(() => {
      status = initialStatus;
      failed = joinFailed;
    }, 2 * STEP_MS);
  };
</script>

<CallStoryFrame class="dark h-dvh">
  <GuestDoorway
    {status}
    meta={STORY_GUEST_META}
    {callTitle}
    {people}
    presentCount={people.length}
    {media}
    {scheduledFor}
    {waitingSince}
    {details}
    {error}
    joinFailed={failed}
    now={() => STORY_NOW}
    onMediaChange={noop}
    onJoin={join}
    onLeaveLobby={() => (status = "ready")}
  />
</CallStoryFrame>
