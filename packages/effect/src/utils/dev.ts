import { Config, Effect } from "effect";

const config = Effect.runSync(
  Effect.all({
    appEnv: Config.string("APP_ENV").pipe(Config.withDefault("development")),
    effectDevTools: Config.boolean("EFFECT_DEVTOOLS").pipe(Config.withDefault(false)),
    runningInSstDev: Config.boolean("RUNNING_IN_SST_DEV").pipe(Config.withDefault(false)),
  }),
);

export const dev = config.appEnv !== "production" || config.runningInSstDev;
export const effectDevTools = dev && config.effectDevTools;
