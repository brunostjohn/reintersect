import { log as baseLog } from "@/log";

export const log = baseLog.child({
  service: "worker",
});
