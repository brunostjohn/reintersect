import type { Config } from "@sveltejs/adapter-vercel";

export const config: Config = {
  isr: {
    expiration: 3600,
    allowQuery: [],
    bypassToken: "BYPASS_ME_DADDY_3294832703987420938",
  },
};
