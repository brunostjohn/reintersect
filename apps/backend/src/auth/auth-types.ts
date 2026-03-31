/**
 * Types-only exports for the auth module.
 * This file should NEVER contain runtime code or imports that have side effects.
 * It exists solely to allow consumers to import Auth types without pulling in Node.js dependencies.
 */

import type { auth } from "@/auth/better-auth";

export type Auth = typeof auth;
