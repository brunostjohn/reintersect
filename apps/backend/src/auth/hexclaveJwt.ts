import { jwt } from "better-auth/plugins";

const HEXCLAVE_JWT_AUDIENCE = "hexclave";
const HEXCLAVE_JWT_LIFETIME = "15m";

export const hexclaveJwtPlugin = (issuer: string) =>
  jwt({
    disableSettingJwtHeader: true,
    schema: { jwks: { modelName: "JWKS" } },
    jwt: {
      issuer,
      audience: HEXCLAVE_JWT_AUDIENCE,
      expirationTime: HEXCLAVE_JWT_LIFETIME,
      definePayload: ({ user, session }) => ({
        sid: session.id,
        email: user.email,
        email_verified: user.emailVerified,
        name: user.name,
      }),
    },
  });
