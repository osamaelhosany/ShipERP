/**
 * Demo build switch. Demo department users (ops@ / finance@ / hr@shiperp.local) and the
 * sign-in hints on the login screen exist only in a demo build: `VITE_DEMO=true npm run build`.
 * A normal install gets the single admin account, which must change its password on first sign-in.
 */
const env = (import.meta as unknown as { env?: Record<string, string | undefined> }).env;

export const DEMO_MODE: boolean = env?.VITE_DEMO === 'true';

/** Random one-time password for a reset: 12 characters with upper, lower, digit and symbol. */
export function tempPassword(rand: (n: number) => number = secureRandom): string {
  const sets = ['ABCDEFGHJKLMNPQRSTUVWXYZ', 'abcdefghijkmnpqrstuvwxyz', '23456789', '@#$%&*!?'];
  const all = sets.join('');
  const chars = sets.map((s) => s[rand(s.length)]);
  while (chars.length < 12) chars.push(all[rand(all.length)]);
  for (let i = chars.length - 1; i > 0; i -= 1) {
    const j = rand(i + 1);
    [chars[i], chars[j]] = [chars[j], chars[i]];
  }
  return chars.join('');
}

function secureRandom(n: number): number {
  const c = (globalThis as { crypto?: { getRandomValues?: (a: Uint32Array) => Uint32Array } }).crypto;
  if (c?.getRandomValues) return c.getRandomValues(new Uint32Array(1))[0] % n;
  return Math.floor(Math.random() * n);
}
