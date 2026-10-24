<script lang="ts">
  import type { Snippet } from "svelte";
  import type { CircleAboutStoryOptions } from "./circleAboutStoryFixtures";
  import { setCustomEmojiAdapter } from "@reintersect/tiptap-svelte";
  import { setIsPhoneContext } from "@reintersect/ui";
  import { setContext } from "svelte";
  import {
    COMPLETE,
    ERRORED,
    type StoryZeroView,
    setStoryZero,
    UNKNOWN,
  } from "$lib/components/agents/storyZero";
  import { AUTH_CTX_KEY } from "$lib/components/authGuard/context";
  import {
    STORY_NOTEPAD_CIRCLES,
    storyCircleRoutines,
    storyCircleWatches,
  } from "$lib/components/circleAgentNotepad/notepadStoryFixtures";
  import { STORY_SESSION } from "$lib/components/circleChat/shell/shellStoryFixtures";
  import { makeStoryCustomEmojiAdapter, STORY_CUSTOM_EMOJI } from "$lib/customEmoji";
  import { setPresenceContext } from "$lib/presence";
  import { provideCircleActivityVisit } from "$lib/stores/circleActivityVisit.svelte";
  import { provideCircleFeedPageSize } from "$lib/stores/circleFeedPageSize";
  import {
    STORY_SELF_MEMBER,
    storyAboutCircle,
    storyAboutMemberCountRows,
    storyAboutMembership,
    storyPresenceOf,
  } from "./circleAboutStoryFixtures";

  interface Props extends CircleAboutStoryOptions {
    children: Snippet;
  }

  const { children, ...options }: Props = $props();

  const MISSING: StoryZeroView = { current: undefined, details: COMPLETE };
  const NONE: StoryZeroView = { current: [], details: COMPLETE };

  setContext(AUTH_CTX_KEY, STORY_SESSION);
  setCustomEmojiAdapter(makeStoryCustomEmojiAdapter(STORY_CUSTOM_EMOJI));
  setPresenceContext({
    isOnline: (memberId) => storyPresenceOf(memberId) === "online",
    presenceOf: storyPresenceOf,
  });
  setIsPhoneContext();
  provideCircleFeedPageSize();
  provideCircleActivityVisit();

  const circleView = (): StoryZeroView => {
    if (options.state === "loading") return { current: undefined, details: UNKNOWN };
    if (options.state === "error") return { current: undefined, details: ERRORED };

    return { current: storyAboutCircle(options), details: COMPLETE };
  };

  const memberCountView = (): StoryZeroView => {
    if (options.state === "loading") return { current: [], details: UNKNOWN };
    if (options.state === "error") return { current: [], details: ERRORED };

    return { current: storyAboutMemberCountRows(options), details: COMPLETE };
  };

  const membershipView = (): StoryZeroView =>
    options.state === "loading"
      ? { current: undefined, details: UNKNOWN }
      : { current: storyAboutMembership(options.role), details: COMPLETE };

  const NOTEPAD_ROUTINES = storyCircleRoutines(STORY_NOTEPAD_CIRCLES.launch);
  const NOTEPAD_WATCHES = storyCircleWatches(STORY_NOTEPAD_CIRCLES.launch);

  const notepadView = (rows: ReadonlyArray<unknown>) => (): StoryZeroView => {
    if (options.state === "loading") return { current: [], details: UNKNOWN };
    if (options.state === "error") return { current: [], details: ERRORED };
    if (options.state === "empty") return NONE;

    return { current: rows, details: COMPLETE };
  };

  const VIEWS: Readonly<Record<string, () => StoryZeroView>> = {
    "circles.thisCircle": circleView,
    "circles.memberPage": memberCountView,
    "circles.meMember": membershipView,
    "circles.myCircles": () => NONE,
    "people.meMember": () => ({ current: STORY_SELF_MEMBER, details: COMPLETE }),
    "connectorResources.byRefs": () => NONE,
    "circleAgentNotepad.circleRoutines": notepadView(NOTEPAD_ROUTINES),
    "circleAgentNotepad.circleWatches": notepadView(NOTEPAD_WATCHES),
  };

  setStoryZero((queryName) => (VIEWS[queryName ?? ""] ?? (() => MISSING))());
</script>

{@render children()}
