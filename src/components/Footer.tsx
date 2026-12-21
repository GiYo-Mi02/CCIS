import React from 'react';
import { Mail, Facebook, Heart, Lock, Instagram } from 'lucide-react';
import { IconDisc } from './home/Decor';
import { useAuth } from '../context/AuthContext';

interface FooterProps {
  onNavClick: (tabId: string) => void;
  onAdminSwitch?: () => void;
  isUmakTheme?: boolean;
}

const links = [
  { id: 'info', label: 'Council Information' },
  { id: 'announcements', label: 'Advisory Center' },
  { id: 'registration', label: 'Event Booking Pass' },
  { id: 'messages', label: 'Direct Messages' }
];

export default function Footer({ onNavClick, onAdminSwitch, isUmakTheme = false }: FooterProps) {
  const { isAdmin } = useAuth();

  return (
    <footer
      className={`rounded-t-[2.5rem] py-12 font-sans text-paper transition-colors duration-500 sm:py-14 ${
        isUmakTheme ? 'bg-[#111c4e]' : 'bg-forest'
      }`}
      id="app-footer"
    >
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">

        <div className="grid grid-cols-1 items-start gap-8 pb-8 md:grid-cols-2 lg:grid-cols-12 lg:gap-10">

          {/* Brand plate */}
          <div className="space-y-4 md:col-span-2 lg:col-span-4">
            <button
              type="button"
              className="group inline-flex cursor-pointer select-none items-center gap-3"
              onClick={() => {
                onNavClick('home');
                window.scrollTo({ top: 0, behavior: 'smooth' });
              }}
              id="footer-brand-logo"
            >
              <div className="flex shrink-0 items-center gap-1.5">
                <img
                  src="/images/home/seal-umak.080b492d.webp"
                  alt="University of Makati Seal"
                  width={44}
                  height={44}
                  loading="lazy"
                  className="h-10 w-10 object-contain md:h-11 md:w-11"
                />
                <img
                  src="/images/home/seal-ccis.5ac4683e.webp"
                  alt="CCIS Logo Seal"
                  width={44}
                  height={44}
                  loading="lazy"
                  className="h-10 w-10 rounded-full object-contain md:h-11 md:w-11"
                />
              </div>

              <div className="flex flex-col justify-center text-left">
                <span className="mb-1 whitespace-nowrap text-sm font-extrabold uppercase leading-none tracking-[0.08em] text-paper transition-colors group-hover:text-sun md:text-[0.9375rem]">
                  UNIVERSITY OF MAKATI
                </span>
                <span className="text-[0.6875rem] font-medium leading-tight text-paper/75 md:text-xs">
                  College of Computing and Information Sciences
                </span>
              </div>
            </button>

            <p className="max-w-sm text-sm leading-relaxed text-paper/75">
              Serving our herons with modern technical foundations, devoted administrative governance, and creative college spirits.
            </p>
          </div>

          {/* Quick Links */}
          <div className="space-y-3.5 md:col-span-1 lg:col-span-2">
            <h4 className="font-display text-lg font-bold text-sun">
              Quick Links
            </h4>
            <ul className="space-y-2 text-sm">
              {links.map((link) => (
                <li key={link.id}>
                  <button
                    onClick={() => {
                      onNavClick(link.id);
                      window.scrollTo({ top: 0, behavior: 'smooth' });
                    }}
                    className="inline-flex min-h-8 items-center text-left text-paper/80 underline-offset-4 transition-colors hover:text-sun hover:underline"
                  >
                    {link.label}
                  </button>
                </li>
              ))}
            </ul>
          </div>

          {/* Contact */}
          <div className="space-y-3.5 md:col-span-1 lg:col-span-3">
            <h4 className="font-display text-lg font-bold text-sun">
              Officer Helpdesk
            </h4>
            <ul className="space-y-2 text-sm text-paper/80">
              <li className="flex items-center gap-2">
                <Mail size={14} className="text-sun" aria-hidden="true" />
                <span>umakccissc@umak.edu.ph</span>
              </li>
              <li className="text-[0.8125rem] leading-relaxed text-paper/70">
                CCIS Office, Admin Building, 3rd Floor
              </li>
              <li className="text-[0.8125rem] leading-relaxed text-paper/70">
                CCIS Student Council, Admin Building, 5th Floor
              </li>
            </ul>
          </div>

          {/* Social */}
          <div className="space-y-3.5 md:col-span-1 lg:col-span-3">
            <h4 className="font-display text-lg font-bold text-sun">
              Connect Online
            </h4>
            <p className="text-sm text-paper/80">Stay attached on local social feeds:</p>
            <div className="flex items-center gap-3">
              <a
                href="https://web.facebook.com/umakccissc"
                target="_blank"
                rel="noreferrer"
                className="rounded-full transition-transform duration-200 hover:-translate-y-0.5"
                aria-label="Facebook"
              >
                <IconDisc icon={Facebook} tone="sun" size="md" />
              </a>
              <a
                href="https://www.instagram.com/umakccissc/"
                target="_blank"
                rel="noreferrer"
                className="rounded-full transition-transform duration-200 hover:-translate-y-0.5"
                aria-label="Instagram"
              >
                <IconDisc icon={Instagram} tone="sun" size="md" />
              </a>
            </div>
          </div>

        </div>

        <div className="mb-6 h-px w-full bg-paper/15" />

        <div className="flex flex-col items-center justify-between gap-4 text-xs text-paper/65 sm:flex-row">
          <span className="text-center sm:text-left">
            © 2026 CCIS Student Council. All Rights Reserved.
            <span className="block mt-1">Product names and logos are trademarks of their owners.</span>
          </span>
          <div className="flex flex-wrap items-center justify-center gap-4">
            <button
              onClick={() => {
                onNavClick('privacy');
                window.scrollTo({ top: 0, behavior: 'smooth' });
              }}
              className="inline-flex min-h-8 items-center underline-offset-4 transition-colors hover:text-sun hover:underline"
            >
              Privacy Policy
            </button>
            <button
              onClick={() => {
                onNavClick('terms');
                window.scrollTo({ top: 0, behavior: 'smooth' });
              }}
              className="inline-flex min-h-8 items-center underline-offset-4 transition-colors hover:text-sun hover:underline"
            >
              Terms of Service
            </button>
            <span className="flex items-center gap-1">
              Built with <Heart size={11} className="fill-rose-500 text-rose-500" aria-label="love" /> by CCIS Student Council
            </span>
            {onAdminSwitch && isAdmin && (
              <button
                onClick={onAdminSwitch}
                className="flex min-h-8 items-center gap-1 text-paper/60 transition-colors hover:text-sun"
                id="footer-admin-link"
              >
                <Lock size={10} />
                Admin Portal
              </button>
            )}
          </div>
        </div>

      </div>
    </footer>
  );
}
