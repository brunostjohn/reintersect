import type { BetterAuthClientPlugin } from "better-auth/client";

export const waitlistClient = () => {
  return {
    id: "waitlist",
    getActions: ($fetch) => {
      return {
        waitlist: {
          add: async (params: { email: string }) => {
            try {
              const response = (await $fetch("/waitlist/add", {
                method: "POST",
                body: params,
                throw: false,
              })) as
                | { data: unknown }
                | {
                    error: {
                      message?: string;
                      status?: number;
                      statusText?: string;
                      code?: string;
                    };
                  };

              if ("error" in response && response.error) {
                const error = response.error;
                return {
                  error: {
                    message: error.message || "Failed to add to waitlist",
                    status: error.status || 500,
                    statusText: error.statusText || "Internal Server Error",
                    code: error.code,
                  },
                };
              }

              if ("data" in response && response.data) {
                return {
                  error: null,
                  data: response.data as {
                    success: boolean;
                    allowedAccess: boolean;
                    alreadyOnWaitlist: boolean;
                    invitationExists: boolean;
                  },
                };
              }

              return {
                error: {
                  message: "Failed to add to waitlist",
                  status: 500,
                  statusText: "Internal Server Error",
                  code: "INTERNAL_SERVER_ERROR",
                },
              };
            } catch (error) {
              const err = error as {
                message?: string;
                status?: number;
                statusText?: string;
                code?: string;
              };
              return {
                error: {
                  message: err.message || "Failed to add to waitlist",
                  status: err.status || 500,
                  statusText: err.statusText || "Internal Server Error",
                  code: err.code,
                },
              };
            }
          },
        },
      };
    },
  } satisfies BetterAuthClientPlugin;
};
