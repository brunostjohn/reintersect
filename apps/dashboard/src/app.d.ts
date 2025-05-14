// See https://svelte.dev/docs/kit/types#app.d.ts
// for information about these interfaces
declare global {
  // eslint-disable-next-line vars-on-top, no-var
  var RE_IN_DESKTOP_ENV: string;

  namespace App {
    // interface Error {}
    // interface Locals {}
    // interface PageData {}
    interface PageState {
      email?: string;
      inviteId?: string;
    }
    // interface Platform {}
  }
}

export {};
