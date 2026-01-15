import "./sentry";

import { Logestic } from "logestic";
import { log } from "./log";
import { app } from "./app";

export { type Auth } from "./auth";
export { type App } from "./app";
export { ac } from "./auth/acl";

app
  .use(Logestic.preset("common"))
  .listen(process.env.IN_PLAYWRIGHT ? 3007 : 3000, () =>
    log.info("Server is running on port 3000")
  );
