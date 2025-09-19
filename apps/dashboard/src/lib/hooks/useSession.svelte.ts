class SessionStore {
  constructor() {}
}

const sessionStore = new SessionStore();

export const useSession = () => sessionStore;
