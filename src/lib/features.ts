/**
 * Features that are still in development. Each is off unless its build variable is set to the
 * exact string 'true', so a production build that does not set it leaves the feature out.
 *
 * Students Showcase: development only until the owner approves its release. Its server side has
 * its own switch (SHOWCASE_ENABLED on Vercel); see api/showcase/media.ts.
 */
export const SHOWCASE_ENABLED: boolean = import.meta.env.VITE_ENABLE_SHOWCASE === 'true';

/**
 * The showcase's linkable addresses: /showcase → { post: null }, /showcase/<uuid> → { post: id },
 * anything else → null. A pure function, so the app can read the address without loading any
 * showcase code; App.tsx calls it only when SHOWCASE_ENABLED.
 */
export function parseShowcasePath(pathname: string): { post: string | null } | null {
  const match = /^\/showcase(?:\/([^/]+))?\/?$/i.exec(pathname);
  if (!match) return null;
  const id = match[1];
  if (id === undefined) return { post: null };
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id) ? { post: id.toLowerCase() } : { post: null };
}

/**
 * "Add to Google Wallet" on the account's attendance pass. Off until the google-wallet-pass Edge
 * Function is deployed with its secrets; see documentation/google-wallet.md.
 */
export const GOOGLE_WALLET_ENABLED: boolean = import.meta.env.VITE_GOOGLE_WALLET_ENABLED === 'true';
