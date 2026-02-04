import { log as baseLog } from "@/log";
import { dev } from "@/dev";

export const log = baseLog.child(
  {
    service: "worker",
  },
  {
    level: dev ? "trace" : undefined,
  },
);
