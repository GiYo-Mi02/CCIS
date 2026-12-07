import React, { useEffect, useRef } from 'react';
import { useHeroMoments } from '../home/heroMomentsStore';

/*
 * The page's one dealt moment (design kit: moments.mjs pick --page service): photo-chapters. The
 * college's four event photographs (the same set the admin console edits for the home hero) are
 * told one large frame at a time while the section holds on screen. Why it moves: these are the
 * moments students should picture when they think of the college, so each gets the full width.
 *
 * The moment's script and styles are the kit's own files, copied unchanged to public/assets/moments
 * and loaded only when this section mounts. The script moves this section's nodes while it is live
 * and puts them back when destroyed, so React never re-renders inside it: the section is remounted
 * (a new key) whenever the photographs change. Under reduced motion, without script, or when the
 * module fails, the chapters stand side by side as written.
 */

/** Typed loosely on purpose: a runtime URL in public/, outside the bundle. */
const MOMENTS_URL: string = '/assets/moments/moments.js';

interface MomentApi {
  destroy?: () => void;
}
interface MomentsModule {
  mount: (el: HTMLElement) => Promise<MomentApi | null>;
}
type MountedElement = HTMLElement & { __momentP?: unknown; __moment?: unknown };

function MomentHost({ chapters }: { chapters: ReadonlyArray<{ id: string; src: string; alt: string; title: string; text: string }> }) {
  const ref = useRef<HTMLElement>(null);

  useEffect(() => {
    const el = ref.current as MountedElement | null;
    if (!el) return;
    let cancelled = false;
    let api: MomentApi | null = null;
    // The loader would otherwise mount every [data-moment] in the document on import.
    (window as Window & { __momentsManual?: boolean }).__momentsManual = true;
    // Started a tick later, so an effect that is set up and torn down at once (Strict Mode) never
    // mounts: two live copies on one element would undo each other.
    const timer = window.setTimeout(() => {
      // An absolute URL: the dev server tags root-relative dynamic imports with ?import and then
      // refuses them as public files; an absolute one is fetched as the plain file it is.
      import(/* @vite-ignore */ new URL(MOMENTS_URL, window.location.origin).href)
        .then((mod: MomentsModule) => (cancelled ? null : mod.mount(el)))
        .then(result => {
          if (cancelled) result?.destroy?.();
          else api = result;
        })
        .catch(() => {
          // The chapters stay as written.
        });
    }, 0);
    return () => {
      window.clearTimeout(timer);
      cancelled = true;
      api?.destroy?.();
      // Let a later mount (React Strict Mode runs effects twice) start afresh on this element.
      delete el.__momentP;
      delete el.__moment;
      el.removeAttribute('data-moment-mounted');
    };
  }, []);

  return (
    <section ref={ref} id="college-moments" aria-labelledby="college-moments-title" data-moment="photo-chapters" className="py-14 sm:py-20">
      {/* The padding stays on .mo-ph (the live section drops its own), so the width adds it back:
          the content edges then match every other section's max-w-7xl inside the same padding. */}
      <div className="mo-ph mx-auto max-w-[82rem] px-4 sm:max-w-[83rem] sm:px-6 lg:max-w-[84rem] lg:px-8">
        <div className="mo-ph__head">
          <h2 id="college-moments-title" className="font-display text-[2rem] font-bold leading-tight text-ink sm:text-[2.625rem]">
            Moments from the college
          </h2>
          <p className="text-[0.9375rem] leading-relaxed text-ink-soft sm:text-base">Four photographs from this year's college events.</p>
        </div>
        <ol className="mo-ph__list">
          {chapters.map(chapter => (
            <li key={chapter.id} className="mo-ph__ch">
              <figure className="mo-ph__pic">
                <img src={chapter.src} alt={chapter.alt} width={1600} height={900} loading="lazy" decoding="async" />
              </figure>
              <h3 className="font-display text-xl font-bold text-ink">{chapter.title}</h3>
              <p className="text-[0.9375rem] leading-relaxed text-ink-soft">{chapter.text}</p>
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}

export default function CollegeMoments() {
  const moments = useHeroMoments();
  const chapters = moments.map(moment => ({
    id: moment.id,
    src: moment.image_url,
    alt: moment.image_alt,
    title: moment.title,
    text: moment.description || moment.event_name,
  }));
  const signature = moments.map(moment => `${moment.id}:${moment.updated_at}`).join('|');
  return <MomentHost key={signature} chapters={chapters} />;
}
