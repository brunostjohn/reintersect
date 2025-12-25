import { Context } from "runed";
import * as Registry from "@effect-atom/atom/Registry";

export const registryContext = new Context<{
  registry: Registry.Registry;
  timeout: ReturnType<typeof setTimeout> | undefined;
}>("registry");
