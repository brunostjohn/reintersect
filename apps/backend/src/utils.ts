import { createId } from "@paralleldrive/cuid2";
import { createHmac } from "crypto";
import { uploadFile } from "./fs";
import { env } from "./env";

// eslint-disable-next-line turbo/no-undeclared-env-vars
export const dev = process.env.NODE_ENV !== "production";
export const appUrl = dev ? "http://localhost:5173" : "https://app.reintersect.com";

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

export const createNovuHash = (subscriberId: string) =>
  createHmac("sha256", env.NOVU_SECRET_KEY).update(subscriberId).digest("hex");

export const createIntercomHash = (userId: string) =>
  createHmac("sha256", env.INTERCOM_HMAC_KEY).update(userId).digest("hex");
