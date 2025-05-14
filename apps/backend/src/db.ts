import { getPrismaClient } from "@reintersect/database";
import { getRedisClient } from "@reintersect/redis";
import { env } from "./env";
import { getFile } from "./fs";

export const db = getPrismaClient(env.DATABASE_URL).$extends({
  name: "imageUrl",
  result: {
    user: {
      imageUrl: {
        needs: { image: true },
        compute: ({ image }) => (image ? getFile({ key: image }) : null),
      },
    },
    organization: {
      logoUrl: {
        needs: { logo: true },
        compute: ({ logo }) => (logo ? getFile({ key: logo }) : null),
      },
    },
  },
});
export const createRedis = () => getRedisClient(env.REDIS_URL);
export const redis = getRedisClient(env.REDIS_URL);
