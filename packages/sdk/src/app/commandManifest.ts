import type { CommandSpec } from "./specTypes";
import { Array, Order } from "effect";

const requiredFirst = Order.mapInput(
  Order.reverse(Order.boolean),
  ({ required }: { readonly required: boolean }) => required,
);

export const commandManifest = (command: CommandSpec) => ({
  name: command.name,
  description: command.description,
  options: Array.sort(command.options, requiredFirst),
});
