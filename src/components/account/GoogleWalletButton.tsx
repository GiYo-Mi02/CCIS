import { useRef, useState } from 'react';
import { GOOGLE_WALLET_ENABLED } from '../../lib/features';
import { GOOGLE_WALLET_BUTTON, isAppleMobile, requestGoogleWalletSave, type GoogleWalletFailure } from '../../lib/googleWallet';

const FAILURES: Record<GoogleWalletFailure, string> = {
  rate_limited: 'Too many tries for now. Wait a while, then try again.',
  not_ready: 'Your pass is not ready for Google Wallet yet. Reload the page and try again.',
  unavailable: 'Google Wallet could not be reached. Try again later.',
};

// Google's minimum button height is 48 px; keep the artwork's aspect ratio.
const HEIGHT = 48;
const WIDTH = Math.round((GOOGLE_WALLET_BUTTON.width / GOOGLE_WALLET_BUTTON.height) * HEIGHT);

/** "Add to Google Wallet" for the student's own attendance pass. */
export default function GoogleWalletButton() {
  const [status, setStatus] = useState<'idle' | 'busy' | GoogleWalletFailure>('idle');
  const [offered] = useState(() => GOOGLE_WALLET_ENABLED && !isAppleMobile(navigator.userAgent, navigator.maxTouchPoints ?? 0));
  const pending = useRef(false);

  if (!offered) return null;

  async function addToWallet() {
    if (pending.current) return;
    pending.current = true;
    setStatus('busy');
    // Open the tab during the click, so popup blockers allow it, then send it to Google.
    const tab = window.open('', '_blank');
    if (tab) {
      tab.opener = null;
      try { tab.document.title = 'Opening Google Wallet…'; } catch { /* not ready yet */ }
    }
    const result = await requestGoogleWalletSave();
    pending.current = false;
    // Compared with === because this project's tsconfig does not narrow on truthiness here.
    if (result.ok === false) {
      tab?.close();
      setStatus(result.reason);
      return;
    }
    setStatus('idle');
    if (tab && !tab.closed) tab.location.replace(result.url);
    else window.location.assign(result.url);
  }

  const busy = status === 'busy';
  return (
    <div className="space-y-2 py-2">
      <button
        type="button"
        onClick={() => void addToWallet()}
        disabled={busy}
        aria-label={busy ? 'Opening Google Wallet' : 'Add to Google Wallet'}
        className="m-2 block w-fit rounded-full focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-forest disabled:opacity-60"
      >
        <img src={GOOGLE_WALLET_BUTTON.src} width={WIDTH} height={HEIGHT} alt="" loading="lazy" decoding="async" className="block h-12 w-auto max-w-full" />
      </button>
      {status !== 'idle' && status !== 'busy' && <p role="alert" className="text-sm text-rose-800">{FAILURES[status]}</p>}
    </div>
  );
}
