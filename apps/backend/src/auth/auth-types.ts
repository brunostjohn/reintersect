/**
 * Types-only exports for the auth module.
 * This file should NEVER contain runtime code or imports that have side effects.
 * It exists solely to allow consumers to import Auth types without pulling in Node.js dependencies.
 */

import type { BetterAuthOptions } from "better-auth";

interface CustomSessionPlugin {
  id: "custom-session";
  $Infer: {
    Session: {
      session: {
        activeMemberId?: string;
      };
      user: Record<string, unknown>;
    };
  };
}

export interface Auth {
  options: {
    plugins: [CustomSessionPlugin];
    user: {
      additionalFields: {
        firstName: {
          type: "string";
          required: false;
        };
        lastName: {
          type: "string";
          required: false;
        };
      };
    };
  } & BetterAuthOptions;
}
