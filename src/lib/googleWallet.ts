// The client is loaded inside the calls (it is already in the app bundle), so the pure helpers
// here can be imported by the Node tests, where the browser-only client cannot load.
const client = async () => (await import('./supabase')).supabase;

/** Google's official button artwork (Wallet brand guidelines), served from public/images/wallet. */
export const GOOGLE_WALLET_BUTTON = { src: '/images/wallet/add-to-google-wallet.83709de6.svg', width: 283, height: 50 } as const;

const SAVE_URL_PREFIX = 'https://pay.google.com/gp/v/save/';

export type GoogleWalletFailure = 'rate_limited' | 'not_ready' | 'unavailable';
export type GoogleWalletSave = { ok: true; url: string } | { ok: false; reason: GoogleWalletFailure };

/** Google Wallet does not run on iPhone or iPad, so the button is not offered there. */
export function isAppleMobile(userAgent: string, maxTouchPoints: number): boolean {
  if (/iPhone|iPad|iPod/i.test(userAgent)) return true;
  // iPadOS reports itself as a Mac; a Mac with a touch screen is an iPad.
  return /Macintosh/i.test(userAgent) && maxTouchPoints > 1;
}

/** Only Google's own save page may be opened from the function's answer. */
export function isGoogleWalletSaveUrl(value: unknown): value is string {
  return typeof value === 'string' && value.startsWith(SAVE_URL_PREFIX) && value.length > SAVE_URL_PREFIX.length && !/\s/.test(value);
}

function statusOf(error: unknown): number | undefined {
  const context = (error as { context?: unknown } | null)?.context;
  return context instanceof Response ? context.status : undefined;
}

/** Writes the caller's pass and returns the link that saves it to Google Wallet. */
export async function requestGoogleWalletSave(): Promise<GoogleWalletSave> {
  try {
    const supabase = await client();
    const { data, error } = await supabase.functions.invoke<{ saveUrl?: unknown }>('google-wallet-pass', { body: { action: 'save' } });
    if (!error && isGoogleWalletSaveUrl(data?.saveUrl)) return { ok: true, url: data.saveUrl };
    const status = statusOf(error);
    if (status === 429) return { ok: false, reason: 'rate_limited' };
    if (status === 403 || status === 409) return { ok: false, reason: 'not_ready' };
    return { ok: false, reason: 'unavailable' };
  } catch {
    return { ok: false, reason: 'unavailable' };
  }
}

/**
 * After the attendance QR is replaced, puts the new QR on a pass the student already saved.
 * Does nothing on Google's side when they never saved one. Failures are ignored: the student
 * can press the button again to refresh the pass.
 */
export function syncGoogleWalletPass(): void {
  void client()
    .then(supabase => supabase.functions.invoke('google-wallet-pass', { body: { action: 'sync' } }))
    .catch(() => undefined);
}
