const MINUTE_MS = 60_000;

let now = $state(new Date());
let ticking = false;

export const minuteClock = {
  get now() {
    return now;
  },
};

export const ensureMinuteClock = () => {
  if (ticking) return;

  ticking = true;
  now = new Date();

  setTimeout(
    () => {
      now = new Date();
      setInterval(() => {
        now = new Date();
      }, MINUTE_MS);
    },
    MINUTE_MS - (Date.now() % MINUTE_MS),
  );
};
