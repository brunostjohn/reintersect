import type { PersonCardExtras } from "#svelte/nodes/mention/types.ts";
import { getContext, hasContext, setContext } from "svelte";

const PERSON_CARD_EXTRAS_KEY = Symbol("person-card-extras");

export const setPersonCardExtras = (extras: PersonCardExtras) =>
  setContext(PERSON_CARD_EXTRAS_KEY, extras);

export const usePersonCardExtras = () =>
  hasContext(PERSON_CARD_EXTRAS_KEY)
    ? getContext<PersonCardExtras>(PERSON_CARD_EXTRAS_KEY)
    : undefined;
