import { useEffect } from 'react';

/**
 * Dismisses the splash that index.html paints before the bundle arrives.
 *
 * The splash itself is plain HTML and CSS (index.html, #boot-splash) so it is on screen from the
 * first frame: rendering it from React meant the page painted first and was then covered, which
 * read as a flash. public/boot.js picks the version before paint:
 *   full  - the first visit in this browser, or any address with ?intro: the animated intro
 *   quick - later visits and the admin console: only the cream ground until the app is ready
 *
 * This waits for the app's fonts (so headings never swap and reflow under the reveal) and, on the
 * first visit, for the intro to finish; then it fades the splash into the page, which shares its
 * cream ground, and lets the home page's own entrance animations start.
 */

export const INTRO_SEEN_KEY = 'ccis_intro_seen';

/** The intro's length, counted from navigation start: its last part lands at about 2.5 s. */
const FULL_INTRO_MS = 2700;
const FULL_INTRO_REDUCED_MS = 1400;
/** Never hold the page longer than this for fonts. */
const FONT_WAIT_CAP_MS = { full: 1500, quick: 800 } as const;
/** The progress bar's final stretch, then the fade. Must match the CSS in index.html. */
const FINISH_MS = 260;
const LEAVE_MS = 700;

let dismissed = false;

function waitForFonts(capMs: number): Promise<void> {
  const fontsReady = document.fonts?.ready.then(() => undefined) ?? Promise.resolve();
  const cap = new Promise<void>((resolve) => window.setTimeout(resolve, capMs));
  return Promise.race([fontsReady, cap]);
}

export default function LoadingScreen(): null {
  useEffect(() => {
    if (dismissed) return;

    const root = document.documentElement;
    const splash = document.getElementById('boot-splash');
    if (!splash) {
      root.removeAttribute('data-booting');
      dismissed = true;
      return;
    }

    const mode = root.dataset.intro === 'full' ? 'full' : 'quick';
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const introMs = mode === 'full' ? (reducedMotion ? FULL_INTRO_REDUCED_MS : FULL_INTRO_MS) : 0;
    const timers: number[] = [];
    let cancelled = false;

    const later = (ms: number) =>
      new Promise<void>((resolve) => {
        timers.push(window.setTimeout(resolve, Math.max(0, ms)));
      });

    Promise.all([waitForFonts(FONT_WAIT_CAP_MS[mode]), later(introMs - performance.now())])
      .then(() => {
        if (cancelled) return undefined;
        splash.dataset.state = 'done';
        return later(mode === 'full' ? FINISH_MS : 0);
      })
      .then(() => {
        if (cancelled) return undefined;
        splash.dataset.state = 'leaving';
        root.removeAttribute('data-booting');
        if (mode === 'full') {
          try {
            window.localStorage.setItem(INTRO_SEEN_KEY, '1');
          } catch {
            // Private mode or storage disabled: the intro simply plays again next time.
          }
        }
        return later(LEAVE_MS);
      })
      .then(() => {
        if (cancelled) return;
        splash.remove();
        dismissed = true;
      });

    return () => {
      cancelled = true;
      timers.forEach((id) => window.clearTimeout(id));
    };
  }, []);

  return null;
}
