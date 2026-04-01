import { setup } from "rivetkit";
import { counter } from "@/rivet/counter";

export const registry = setup({
  use: { counter },
  managerPort: 2137,
});

export type Registry = typeof registry;
