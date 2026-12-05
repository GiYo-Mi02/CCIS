import React from 'react';
import { Mail, Facebook, Heart, Lock, Instagram } from 'lucide-react';
import CouncilSeal from './CouncilSeal';
import { PictogramDisc } from './ui/Sign';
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
      className={`border-t-[3px] py-12 font-sans text-plate transition-colors duration-500 ${
        isUmakTheme ? 'border-[#f5ec3a] bg-[#111c4e]' : 'border-lettering bg-enamel-deep'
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
              <div className="flex shrink-0 items-center gap-2">
                <img
                  src="/images/UMak_Logo.png"
                  alt="University of Makati Seal"
                  width={44}
                  height={44}
                  className="h-10 w-10 object-contain md:h-11 md:w-11"
                />
                <CouncilSeal
                  size={42}
                  interactive={false}
                  src="/images/CCIS-Logo.png"
                  className="h-10 w-10 md:h-11 md:w-11"
                />
              </div>

              <div className="flex flex-col justify-center">
                <span className="mb-1 whitespace-nowrap font-sign text-[1.15rem] font-bold uppercase leading-none tracking-[0.07em] text-plate transition-colors group-hover:text-lettering md:text-[1.3rem]">
                  UNIVERSITY OF MAKATI
                </span>
                <span className="text-[0.6875rem] font-medium leading-tight text-plate/80 transition-colors group-hover:text-plate md:text-xs">
                  College of Computing and Information Sciences
                </span>
              </div>
            </button>

            <p className="max-w-sm text-sm leading-relaxed text-plate/75">
              Serving our herons with modern technical foundations, devoted administrative governance, and creative college spirits.
            </p>
          </div>

          {/* Quick Links */}
          <div className="space-y-3.5 md:col-span-1 lg:col-span-2">
            <h4 className="font-sign text-lg font-bold uppercase tracking-[0.1em] text-lettering">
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
                    className="text-plate/80 underline-offset-4 transition-colors hover:text-lettering hover:underline"
                  >
                    {link.label}
                  </button>
                </li>
              ))}
            </ul>
          </div>

          {/* Contact */}
          <div className="space-y-3.5 md:col-span-1 lg:col-span-3">
            <h4 className="font-sign text-lg font-bold uppercase tracking-[0.1em] text-lettering">
              Officer Helpdesk
            </h4>
            <ul className="space-y-2 text-sm text-plate/80">
              <li className="flex items-center gap-2">
                <Mail size={14} className="text-lettering" aria-hidden="true" />
                <span>umakccissc@umak.edu.ph</span>
              </li>
              <li className="text-[0.8125rem] italic leading-relaxed text-plate/70">
                CCIS Office, Admin Building, 3rd Floor
              </li>
              <li className="text-[0.8125rem] italic leading-relaxed text-plate/70">
                CCIS Student Council, Admin Building, 5th Floor
              </li>
            </ul>
          </div>

          {/* Social */}
          <div className="space-y-3.5 md:col-span-1 lg:col-span-3">
            <h4 className="font-sign text-lg font-bold uppercase tracking-[0.1em] text-lettering">
              Connect Online
            </h4>
            <p className="text-sm text-plate/80">Stay attached on local social feeds:</p>
            <div className="flex items-center gap-3">
              <a
                href="https://web.facebook.com/umakccissc"
                target="_blank"
                rel="noreferrer"
                className="rounded-full transition-transform duration-200 hover:scale-105"
                aria-label="Facebook"
              >
                <PictogramDisc icon={Facebook} size="md" />
              </a>
              <a
                href="https://www.instagram.com/umakccissc/"
                target="_blank"
                rel="noreferrer"
                className="rounded-full transition-transform duration-200 hover:scale-105"
                aria-label="Instagram"
              >
                <PictogramDisc icon={Instagram} size="md" />
              </a>
            </div>
          </div>

        </div>

        <div className="mb-6 h-px w-full bg-plate/15" />

        <div className="flex flex-col items-center justify-between gap-4 font-mono text-[0.6875rem] text-plate/65 sm:flex-row">
          <span>
            © 2026 CCIS Student Council. All Rights Reserved.
          </span>
          <div className="flex flex-wrap items-center justify-center gap-4">
            <button
              onClick={() => {
                onNavClick('privacy');
                window.scrollTo({ top: 0, behavior: 'smooth' });
              }}
              className="underline-offset-4 transition-colors hover:text-lettering hover:underline"
            >
              Privacy Policy
            </button>
            <span className="flex items-center gap-1">
              Built with <Heart size={11} className="fill-rose-500 text-rose-500" aria-label="love" /> by CCIS Student Council
            </span>
            {onAdminSwitch && isAdmin && (
              <button
                onClick={onAdminSwitch}
                className="flex items-center gap-1 text-plate/60 transition-colors hover:text-lettering"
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
