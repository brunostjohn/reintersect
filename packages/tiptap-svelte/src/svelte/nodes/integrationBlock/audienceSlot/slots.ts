import type { IntegrationBlockAudienceSlot } from "@reintersect/tiptap/isomorphic/blockUiView";
import { AudienceSlots } from "@reintersect/tiptap/isomorphic/blockUiView";
import { getContext, setContext } from "svelte";

const AUDIENCE_SLOTS_KEY: unique symbol = Symbol.for(
  "@reintersect/tiptap/integration-block-audience-slots",
);

export const provideAudienceSlots = (rows: () => ReadonlyArray<IntegrationBlockAudienceSlot>) =>
  setContext(AUDIENCE_SLOTS_KEY, new AudienceSlots(rows));

export const enterAudienceSlot = (slots: AudienceSlots, slot: string) =>
  setContext(AUDIENCE_SLOTS_KEY, slots.enter(slot));

export const useAudienceSlots = () => getContext<AudienceSlots | undefined>(AUDIENCE_SLOTS_KEY);
