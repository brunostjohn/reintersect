import type * as Registry from "@effect-atom/atom/Registry";
import { Context } from "runed";

export const registryContext = new Context<{
  registry: Registry.Registry;
  timeout: ReturnType<typeof setTimeout> | undefined;
}>("registry");
