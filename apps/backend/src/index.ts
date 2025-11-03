import "./sentry";

import { Logestic } from "logestic";
import { log } from "./log";
import { app } from "./app";
import { plugin } from "bun";
import { bunPluginPino } from "bun-plugin-pino";

export { type Auth } from "./auth";
export { type App } from "./app";
export { ac } from "./auth/acl";

plugin(bunPluginPino({ transports: ["@axiomhq/pino"] }));

app.use(Logestic.preset("common")).listen(3000, () => log.info("Server is running on port 3000"));
