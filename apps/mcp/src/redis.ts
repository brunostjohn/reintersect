/// <reference types="@redis/client" />
/// <reference types="redis" />
/// <reference types="@redis/json" />
/// <reference types="@redis/search" />
/// <reference types="@redis/time-series" />
/// <reference types="@redis/bloom" />

import { createClient } from "redis";
import { env } from "@/env";

export const redis = createClient({ url: env.REDIS_URL });
