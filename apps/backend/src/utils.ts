import { createId } from "@paralleldrive/cuid2";
import { createHmac } from "crypto";
import slugify from "slugify";
import { uploadFile } from "./fs";
import { createRedis, db, redis } from "./db";
import { dev } from "./dev";
import { env } from "./env";
export { dev };

export * from "./effectUtils";

const resolveRootSubdomain = (resource: "api" | "dashboard" | "panopticon") => {
  const subdomain = process.env.APP_STAGE as string;
  if (subdomain === "production")
    return `https://${resource === "dashboard" ? "app" : resource}.reintersect.com`;
  return `https://${subdomain}.${resource}-internal.corp.reintersect.com`;
};

export const objectIf = <T>(expr: boolean, obj: T | undefined): T | undefined => {
  if (!expr) return undefined;
  return obj;
};

export const appUrl = dev
  ? `http://localhost:${process.env.IN_PLAYWRIGHT ? "5177" : "5173"}`
  : resolveRootSubdomain("dashboard");

export const backendUrl = dev ? "http://localhost:3000" : resolveRootSubdomain("api");

export const createPubSub = async (channel: string, onError?: (err: Error) => void) => {
  const pub = redis;
  const sub = createRedis();

  await sub.subscribe(channel, (err) => {
    if (err) {
      onError?.(err);
    }
  });

  return { pub, sub };
};

export const genOrgSlug = async (name: string, id?: string, attempts = 0): Promise<string> => {
  const slugMaybe = slugify(name, {
    lower: true,
    remove: /[^a-zA-Z0-9\d:]/g,
    strict: true,
    trim: true,
  });

  const slugAttempts = `${slugMaybe}-${attempts}`;

  const { result: slug } = await db.organization.findFirst({
    where: {
      slug: attempts > 0 ? slugAttempts : slugMaybe,
    },
    select: {
      slug: true,
      id: true,
    },
  });

  if (slug) {
    return genOrgSlug(name, id, attempts + 1);
  }

  return attempts > 0 ? slugAttempts : slugMaybe;
};

export const uploadUserImage = async (image: File, userId: string) => {
  const file = await image.arrayBuffer();
  const key = `userProfiles/${userId}/${createId()}.${image.type.split("/")[1]}`;
  await uploadFile({
    key,
    file,
  });

  return key;
};

export const uploadOrgImage = async (image: File, orgId: string) => {
  const file = await image.arrayBuffer();
  const key = `orgProfiles/${orgId}/${createId()}.${image.type.split("/")[1]}`;
  await uploadFile({
    key,
    file,
  });

  return key;
};

export const createIntercomHash = (userId: string) =>
  createHmac("sha256", env.INTERCOM_HMAC_KEY).update(userId).digest("hex");

export const createFeaturebaseHash = (userId: string) =>
  createHmac("sha256", env.FEATUREBASE_USER_HASH_KEY).update(userId).digest("hex");

export const validatePaid = async (orgId: string) => {
  // TEMPORARILY DISABLED UNTIL MIGRATION IS COMPLETED
  //
  // const { result: subscription } = await db.subscription.findFirst({
  //   where: {
  //     referenceId: orgId,
  //     status: {
  //       in: ["active", "past_due"],
  //     },
  //   },
  //   orderBy: {
  //     createdAt: "desc",
  //   },
  //   take: 1,
  // });

  // if (!subscription) {
  //   return new Response("Unauthorized", { status: 401 });
  // }

  return null;
};
