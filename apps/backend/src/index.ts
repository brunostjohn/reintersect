import { app } from "./app";
import { log } from "./log";

app.listen(3000, () => log.info("Server is running on port 3000"));
