import type { DiscordTransportShape } from "./types";
import { DefaultRestOptions } from "@discordjs/rest";
import { Effect } from "effect";

const defaultTransport: DiscordTransportShape = { makeRequest: DefaultRestOptions.makeRequest };

export class DiscordTransport extends Effect.Service<DiscordTransport>()(
  "@reintersect/effect/services/DiscordTransport",
  { succeed: defaultTransport },
) {}
