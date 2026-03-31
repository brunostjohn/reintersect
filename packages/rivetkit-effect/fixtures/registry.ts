import { counter } from "@fixtures/counter";
import { simple } from "@fixtures/simple";
import { setup } from "rivetkit";

export const registry = setup({
  use: { counter, simple },
});
