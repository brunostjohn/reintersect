import { setup } from "rivetkit";
import { counter } from "./counter";
import { simple } from "./simple";

export const registry = setup({
  use: { counter, simple },
});
