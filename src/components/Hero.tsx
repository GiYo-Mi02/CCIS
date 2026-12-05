import React, { useState, useEffect } from 'react';
import { ArrowRight } from 'lucide-react';

interface HeroProps {
  onLearnMoreClick: () => void;
  onAnnouncementsClick: () => void;
}

// Optimized WebP renditions of the campus photographs (1280 px wide, 41-111 KB each).
const HERO_IMAGES = [
  { src: '/images/hero-1.webp', width: 1280, height: 474 },
  { src: '/images/hero-2.webp', width: 1280, height: 853 },
  { src: '/images/hero-3.webp', width: 1280, height: 474 },
];

/** The lead sign: the tagline at sign scale, the primary action, and (wide screens) a framed window onto campus. */
export default function Hero({ onLearnMoreClick, onAnnouncementsClick }: HeroProps) {
  const [currentImage, setCurrentImage] = useState(0);
  const [showPhoto, setShowPhoto] = useState(false);

  // The photograph is for wide screens only: a phone never downloads it. Only the active image is mounted.
  useEffect(() => {
    const wide = window.matchMedia('(min-width: 1024px)');
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
    const sync = () => setShowPhoto(wide.matches);
    sync();
    wide.addEventListener('change', sync);

    const interval = window.setInterval(() => {
      if (wide.matches && !reduced.matches) setCurrentImage(prev => (prev + 1) % HERO_IMAGES.length);
    }, 6000);
    return () => {
      wide.removeEventListener('change', sync);
      window.clearInterval(interval);
    };
  }, []);

  const active = HERO_IMAGES[currentImage];

  return (
    <section
      className="relative w-full bg-enamel-deep"
      id="hero-section"
      style={showPhoto ? { minHeight: 'clamp(30rem, calc(100svh - 4rem), 48rem)' } : undefined}
    >
      <div
        className="mx-auto grid w-full max-w-7xl items-stretch gap-4 px-4 sm:px-6 lg:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)] lg:px-8"
        style={{ paddingBlock: 'clamp(1rem, 4svh, 2.5rem)' }}
      >
        {/* Lead sign */}
        <div className="@container relative flex flex-col justify-between rounded-lg border-[3px] border-lettering bg-enamel p-5 shadow-[0_24px_40px_-24px_rgba(0,0,0,0.8)] before:pointer-events-none before:absolute before:inset-1.5 before:rounded-[5px] before:border before:border-lettering/30 sm:p-8 lg:p-10">
          <h1
            className="animate-sign-in font-sign font-extrabold uppercase leading-[0.9] text-plate"
            style={{ fontSize: 'clamp(3rem, min(20cqw, 12svh), 6rem)' }}
          >
            Code.<br />
            Create.<br />
            <span className="text-lettering">Connect.</span>
          </h1>

          <div className="mt-6 space-y-6">
            <p
              className="animate-sign-in max-w-md text-base leading-relaxed text-plate/85 md:text-lg"
              style={{ animationDelay: '0.18s' }}
            >
              The central platform for all College of Computing and Information Sciences student initiatives, announcements, events, and dynamic representative helpdesks.
            </p>

            <div className="animate-sign-in flex flex-col gap-3" style={{ animationDelay: '0.3s' }}>
              <button
                onClick={onAnnouncementsClick}
                className="flex w-full items-center justify-between gap-4 rounded-md bg-lettering px-5 py-4 font-sign text-[1.625rem] font-extrabold uppercase leading-none tracking-[0.08em] text-enamel-deep transition-[background-color,transform] duration-200 ease-out hover:bg-lettering-hover active:scale-[0.985]"
                id="hero-cta-announcements"
              >
                EXPLORE BULLETINS
                <ArrowRight aria-hidden="true" size={30} strokeWidth={2.75} />
              </button>

              <button
                onClick={onLearnMoreClick}
                className="flex w-full items-center justify-between gap-4 rounded-md border-2 border-plate/40 px-5 py-3 font-sign text-xl font-bold uppercase leading-none tracking-[0.08em] text-plate transition-[border-color,color] duration-200 ease-out hover:border-lettering hover:text-lettering"
                id="hero-cta-learn-more"
              >
                About the Council
                <ArrowRight aria-hidden="true" size={22} strokeWidth={2.5} />
              </button>
            </div>
          </div>
        </div>

        {/* Window onto campus (wide screens) */}
        {showPhoto && (
          <div className="relative hidden aspect-[16/10] self-center overflow-hidden rounded-lg border-[3px] border-lettering bg-enamel lg:block">
            <img
              key={active.src}
              src={active.src}
              width={active.width}
              height={active.height}
              alt={`CCIS Hero ${currentImage + 1}`}
              decoding="async"
              className="animate-fade-in absolute inset-0 h-full w-full object-cover"
              referrerPolicy="no-referrer"
            />
            <div className="absolute inset-x-0 bottom-0 flex items-center justify-end gap-2 bg-linear-to-t from-enamel-deep/90 to-transparent p-4">
              {HERO_IMAGES.map((image, idx) => (
                <button
                  key={image.src}
                  onClick={() => setCurrentImage(idx)}
                  className={`h-3 rounded-sm transition-[width,background-color] duration-300 ease-out ${
                    currentImage === idx ? 'w-8 bg-lettering' : 'w-3 bg-plate/45 hover:bg-plate/75'
                  }`}
                  aria-label={`Show hero image ${idx + 1}`}
                  aria-current={currentImage === idx}
                />
              ))}
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
