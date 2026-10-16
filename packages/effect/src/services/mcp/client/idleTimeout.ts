interface IdleTimeoutRequestInit extends RequestInit {
  readonly timeout: false;
}

export const withoutIdleTimeout =
  <Input>(fetch: (input: Input, init?: RequestInit) => Promise<Response>) =>
  (input: Input, init?: RequestInit) => {
    const request: IdleTimeoutRequestInit = { ...init, timeout: false };

    return fetch(input, request);
  };
