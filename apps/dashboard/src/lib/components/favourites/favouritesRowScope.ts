import { getContext, setContext } from "svelte";

const FAVOURITES_ROW_SCOPE_KEY = Symbol("favouritesRowScope");

export const provideFavouritesRowScope = () => setContext(FAVOURITES_ROW_SCOPE_KEY, true);

export const isFavouritesRowScope = () =>
  getContext<boolean | undefined>(FAVOURITES_ROW_SCOPE_KEY) === true;
