import { setMentionAdapter, UPLOAD_PROVIDER_CONTEXT_KEY } from "@reintersect/tiptap-svelte";
import { setContext } from "svelte";
import { storyUploadProvider } from "$lib/components/circleChat/composer/composerStoryFixtures";
import { setRealtimeActivityContext } from "$lib/realtimeActivity";
import { setActiveCircleContext } from "$lib/stores/activeCircle.svelte";

export const setStoryTypingContext = (typers: ReadonlyArray<string> = []) => {
  const activity = setRealtimeActivityContext();
  activity.registerTypingScope = () => () => undefined;
  activity.pulseTyping = () => undefined;
  activity.stopTyping = () => undefined;
  activity.getTypers = () => [...typers];
  activity.registerObservedPost = () => () => undefined;
  activity.registerViewingPost = () => () => undefined;
  activity.registerViewingCircle = () => () => undefined;
};

export const setStoryComposerContexts = (typers: ReadonlyArray<string> = []) => {
  setActiveCircleContext();
  setContext(UPLOAD_PROVIDER_CONTEXT_KEY, storyUploadProvider);
  setMentionAdapter({ search: () => Promise.resolve([]) });
  setStoryTypingContext(typers);
};
