import { page } from "$app/state";

const landed = { hash: "" };

const setHash = (hash: string) => {
  landed.hash = hash;
  Object.assign(page, { url: new URL(`${location.origin}/${hash}`) });
};

export const landOn = (hash: string) => {
  setHash(hash);

  return () => {
    if (landed.hash === hash) setHash("");
  };
};
