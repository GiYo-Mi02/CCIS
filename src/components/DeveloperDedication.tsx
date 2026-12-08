import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Github, Linkedin, Mail, Code, ShieldCheck, X, Sparkles, CheckCircle2, Globe } from 'lucide-react';

// ============================================================================
// DEVELOPER INFO CONFIGURATION
// You can edit the developer names, descriptions, quotes, and links below.
// ============================================================================

interface Developer {
  name: string;
  role: string;
  initials: string;
  department: string;
  quote: string;
  email?: string;
  github: string;
  linkedin: string;
  portfolioUrl?: string;
  bio: string;
  contributions: string[];
  tags: string[];
  photoUrl?: string; // Optional: e.g. "images/photo.png" or "https://..."
}

const LEAD_DEVELOPER: Developer = {
  name: "Gio Joshua Gonzales",
  role: "Lead Developer & Architect",
  initials: "GJ",
  department: "ENGINEERING",
  quote: "Designed and engineered the core portal architecture with passion.",
  email: "ggonzales.k12254495@umak.edu.ph",
  github: "https://github.com/GiYo-Mi02",
  linkedin: "#",
  // ==========================================================================
  // HOW TO CHANGE PICTURE:
  // 1. Upload your photo (e.g. "my-avatar.jpg") to the "public/images" directory
  // 2. Change the photoUrl line below to: photoUrl: "images/my-avatar.jpg"
  // ==========================================================================
  photoUrl: "/images/dev-gio.2d1566d7.webp", 
  bio: "Gio took on the primary responsibility of structuring the CCIS Centralized Portal. From defining the relational database schema in Supabase to engineering real-time synchronization hooks and securing critical endpoints, he focused on building a secure, scalable, and lightning-fast student resource center.",
  tags: ["Full-Stack Dev", "Database Architect", "UI/UX Designer"],
  contributions: [
    "End-to-End System Architecture & Client-Server Integration",
    "Supabase Database Design & Real-Time Syncing Subscriptions",
    "Interactive Academic Calendar Grid & Portal Tooltips",
    "Administrative Operations Dashboard & Moderation Tools",
    "Security Operations (IP banning & profanity filters)"
  ]
};

const QA_DEVELOPER: Developer = {
  name: "John Christoper Diaz",
  role: "Quality Assurance Specialist",
  initials: "QA",
  department: "QA TEAM",
  quote: "Drove comprehensive testing and security audits for stable operations.",
  email: "johnchristoper.diaz@example.com",
  github: "#",
  linkedin: "#",
  // ==========================================================================
  // HOW TO CHANGE PICTURE:
  // 1. Upload your photo (e.g. "qa-avatar.jpg") to the "public/images" directory
  // 2. Change the photoUrl line below to: photoUrl: "images/qa-avatar.jpg"
  // ==========================================================================
  photoUrl: "/images/dev-john.09ee3063.webp", 
  bio: "The QA Specialist ensured the integrity and reliability of the entire platform. By validating student workflows, simulating edge cases in event registration, testing the responsive layouts across multiple device viewports, and checking safety compliance, they guaranteed a bulletproof release.",
  tags: ["Feature Testing", "Performance Audit", "Security QA"],
  contributions: [
    "E2E Student Registration Workflow & Edge Case Validation",
    "Cross-device Compatibility & Mobile UI/UX Responsiveness",
    "Security Auditing & SQL Edge Case Vulnerability Scanning",
    "Performance Benchmarking & Loading Optimization Checks",
    "Email Worker & Background Notification Queue Verification"
  ]
};

const CHARLES_TOGLE: Developer = {
  name: "Charles Togle",
  role: "Full-Stack Engineer",
  initials: "CT",
  department: "ENGINEERING",
  quote: "Built the systems that keep the portal secure, reliable, and ready to scale.",
  email: "ctogle.a12345617@umak.edu.ph",
  github: "https://github.com/CharlesTogle",
  linkedin: "#",
  portfolioUrl: "https://6digits.dev",
  photoUrl: "images/charles-togle.webp",
  bio: "Charles contributed across the CCIS Centralized Portal's application and infrastructure layers. His work spans student-facing experiences, administrative operations, access control, media workflows, observability, and automated security and reliability checks that keep the platform dependable as it grows.",
  tags: ["Full-Stack Dev", "Platform Security", "Product Engineer"],
  contributions: [
    "Admin Role Preview & Permission-Aware Operations",
    "Profile, Media, and Storage Authorization Hardening",
    "Event Calendar, Registration, and Officer Management Workflows",
    "Client Error Telemetry & Production Release Readiness",
    "Accessibility, Responsive UI, and Performance Improvements"
  ]
};

function DeveloperCard({ developer, onSelect }: { developer: Developer; onSelect: (developer: Developer, trigger: HTMLButtonElement) => void }) {
  return (
    <button
      type="button"
      onClick={(event) => onSelect(developer, event.currentTarget)}
      className="relative w-full max-w-62.5 h-97.5 group overflow-visible mt-0 mb-0 flex flex-col justify-end text-left transition-colors duration-500 cursor-pointer"
      id={`dev-card-${developer.initials.toLowerCase()}`}
    >
      <div className="absolute inset-x-0 bottom-0 top-10 rounded-3xl border-2 border-[#F5B400]/15 translate-x-3 translate-y-3 -rotate-3 pointer-events-none group-hover:translate-x-0 group-hover:translate-y-0 group-hover:rotate-0 group-hover:border-[#F5B400]/35 transition-[background-color,border-color,color,box-shadow,transform] duration-500" />
      <div className="absolute inset-x-0 bottom-0 top-10 bg-linear-to-br from-[#163628] via-[#0E2219] to-[#060D0A] rounded-3xl border border-white/10 shadow-2xl group-hover:shadow-[0_30px_60px_rgba(0,0,0,0.6)] group-hover:shadow-[#123524]/30 transition-[background-color,border-color,color,box-shadow,transform] duration-500 origin-bottom transform group-hover:scale-[1.02] group-hover:-translate-y-3.5 -rotate-1 group-hover:rotate-0 overflow-hidden" />
      <div className="absolute top-16 right-4 font-mono font-black text-[#F5B400]/10 group-hover:text-[#F5B400]/30 text-[9px] uppercase tracking-[0.3em] transition-[background-color,border-color,color,box-shadow,transform] duration-500 [writing-mode:vertical-lr] select-none pointer-events-none group-hover:translate-y-2">
        {developer.department}
      </div>
      <div className="absolute bottom-20 left-1/2 -translate-x-1/2 w-[92%] h-[92%] overflow-hidden rounded-2xl border border-white/10 shadow-lg bg-white/5 pointer-events-none z-10 group-hover:shadow-2xl group-hover:scale-106 group-hover:-translate-y-4 group-hover:border-[#F5B400]/30 transition-[background-color,border-color,color,box-shadow,transform] duration-500 origin-bottom">
        {developer.photoUrl ? (
          <div className="relative w-full h-full">
            <img src={developer.photoUrl} alt={developer.name} width={640} height={905} loading="lazy" decoding="async" className="w-full h-full object-cover select-none" />
            <div className="absolute inset-x-0 bottom-0 h-20 bg-linear-to-t from-black/90 via-black/40 to-transparent pointer-events-none" />
          </div>
        ) : (
          <div className="w-full h-full bg-linear-to-br from-[#1A3C2E]/80 to-[#123524] text-[#F5B400] flex flex-col items-center justify-center font-serif font-black text-4xl select-none relative">
            {developer.initials}
            <span className="font-mono text-[9px] font-bold text-[#F5B400]/60 uppercase tracking-widest mt-2 flex items-center gap-1"><Code size={10} /> {developer.role}</span>
          </div>
        )}
      </div>
      <div className="absolute bottom-4 left-4 right-4 bg-[#07130F]/90 backdrop-blur-md border border-white/10 p-3.5 rounded-2xl z-20 text-left shadow-2xl group-hover:shadow-[0_15px_30px_rgba(0,0,0,0.5)] group-hover:border-[#F5B400]/40 group-hover:-translate-y-4 transition-[background-color,border-color,color,box-shadow,transform] duration-500 flex flex-col justify-between">
        <div>
          <h3 className="font-sans font-black text-white text-xs md:text-sm group-hover:text-[#F5B400] transition-colors leading-tight mb-0.5 truncate">{developer.name}</h3>
          <span className="block font-mono text-[8px] md:text-[9px] font-black text-[#F5B400]/80 uppercase tracking-wider leading-none">{developer.role}</span>
        </div>
        <div className="flex items-center justify-between mt-2 pt-1.5 border-t border-white/10">
          <span className="text-[8px] font-mono text-stone-400 uppercase tracking-wider">Click to view details</span>
          <Sparkles size={10} className="text-[#F5B400] animate-pulse" />
        </div>
      </div>
    </button>
  );
}

const DEVELOPER_PANELS = ['About', 'Contributions', 'Links'] as const;

export default function DeveloperDedication() {
  const [selectedDev, setSelectedDev] = useState<Developer | null>(null);
  const [developerPanel, setDeveloperPanel] = useState<(typeof DEVELOPER_PANELS)[number]>('About');
  const dialogRef = useRef<HTMLDialogElement>(null);
  const lastTriggerRef = useRef<HTMLButtonElement>(null);

  const closeDialog = () => {
    dialogRef.current?.close();
    setSelectedDev(null);
    lastTriggerRef.current?.focus();
  };

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    const handleBackdropClick = (event: MouseEvent) => {
      if (event.target === dialog) closeDialog();
    };
    const handleCancel = (event: Event) => {
      event.preventDefault();
      closeDialog();
    };

    dialog.addEventListener('click', handleBackdropClick);
    dialog.addEventListener('cancel', handleCancel);
    return () => {
      dialog.removeEventListener('click', handleBackdropClick);
      dialog.removeEventListener('cancel', handleCancel);
    };
  }, [selectedDev]);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (selectedDev) {
      if (!dialog.open) dialog.showModal();
      dialog.querySelector<HTMLButtonElement>('[data-dialog-close]')?.focus();
    } else if (dialog.open) {
      dialog.close();
    }
  }, [selectedDev]);

  useEffect(() => {
    if (!selectedDev) return;

    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    return () => {
      document.body.style.overflow = previousOverflow;
    };
  }, [selectedDev]);

  return (
    <section className="border-b border-[#123524]/10 bg-[#FAF7EA]/50 py-16 font-sans" id="developer-dedication">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 xl:gap-10 items-center">
          
          {/* Left Column: Dedication Text, Mission & Tech Stack */}
          <div className="lg:col-span-5 space-y-5 text-left animate-fade-in">
            <span className="font-mono text-xs font-bold uppercase tracking-[0.2em] text-[#5E6E64]">The Engineering Team</span>
            <h2 className="font-marcellus text-3xl leading-tight text-[#123524] md:text-4xl">
              Behind the Portal
            </h2>
            <div className="h-1 w-16 rounded-full bg-[#FFBC00]" />
            <p className="text-[#5E6E64] text-sm md:text-base leading-relaxed">
              This portal serves as the digital gateway for the College of Computer and Information Sciences student body. Crafted with modern web technologies, it ensures responsive, secure, and intuitive accessibility to college news and organizational events.
            </p>

            {/* Quick Stats Grid */}
            <div className="grid grid-cols-2 gap-4 py-2">
              <div className="flex items-center gap-3 rounded-xl border border-[#123524]/10 bg-white p-4 shadow-sm">
                <div className="rounded-lg bg-[#FAF7EA] p-2 text-[#FFBC00]">
                  <Code size={18} />
                </div>
                <div>
                  <span className="block text-[10px] font-mono text-[#5E6E64] uppercase tracking-wider">BUILT FOR</span>
                  <span className="block font-black text-sm text-[#1A3C2E]">CCIS Students</span>
                </div>
              </div>
              <div className="flex items-center gap-3 rounded-xl border border-[#123524]/10 bg-white p-4 shadow-sm">
                <div className="rounded-lg bg-[#FAF7EA] p-2 text-[#123524]">
                  <ShieldCheck size={18} />
                </div>
                <div>
                  <span className="block text-[10px] font-mono text-[#5E6E64] uppercase tracking-wider">POWERED BY</span>
                  <span className="block font-black text-sm text-[#1A3C2E]">Coffee and Code</span>
                </div>
              </div>
            </div>

            {/* Tech Stack Badges */}
            <div className="pt-2">
              <span className="mb-3 block text-xs font-mono uppercase tracking-wider text-[#5E6E64]">Core Platform Stack</span>
              <div className="flex flex-wrap gap-2">
                {["React 19", "TypeScript", "Vite", "Supabase", "Tailwind CSS v4", "GSAP"].map(tech => (
                  <span key={tech} className="cursor-default rounded-lg border border-[#123524]/10 bg-white px-3 py-1.5 text-xs font-mono font-medium text-[#123524] shadow-sm transition-colors duration-300 hover:border-[#FFBC00]">
                    {tech}
                  </span>
                ))}
              </div>
            </div>
          </div>

          {/* Right Column: Clickable 3D Officer-Style Cards */}
          <div className="lg:col-span-7 grid grid-cols-1 sm:grid-cols-3 gap-y-16 gap-x-4 pt-14 sm:gap-4 lg:pt-0 xl:gap-2 justify-items-center min-w-0">
            {[LEAD_DEVELOPER, QA_DEVELOPER, CHARLES_TOGLE].map((developer) => (
              <DeveloperCard
                key={developer.name}
                developer={developer}
                onSelect={(selected, trigger) => {
                  lastTriggerRef.current = trigger;
                  setDeveloperPanel('About');
                  setSelectedDev(selected);
                }}
              />
            ))}
          </div>

        </div>
      </div>

      {/* PORTFOLIO MODAL (Rendered at Root using Portal to avoid animated stacking context bugs) */}
      {selectedDev && createPortal(
        <dialog
          ref={dialogRef}
          className="fixed inset-0 z-9999 m-0 grid h-full w-full max-h-none max-w-none place-items-center overflow-hidden bg-black/70 p-3 font-sans backdrop-blur-xs sm:p-4"
          aria-labelledby="developer-modal-title"
        >
          <div className="developer-dialog-card relative w-full max-w-4xl overflow-hidden rounded-3xl border border-white/15 bg-[#123524] text-[#FAF7EA] shadow-2xl">
            <button
              type="button"
              data-dialog-close
              onClick={closeDialog}
              className="absolute right-2 top-2 z-10 grid h-10 w-10 place-items-center rounded-full border border-white/25 bg-[#07130F] text-white hover:bg-forest-raised focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sun"
              aria-label="Close developer details"
            >
              <X size={18} aria-hidden="true" />
            </button>

            <div className="developer-dialog-portrait relative grid shrink-0 place-items-center overflow-hidden rounded-full bg-[#07130F]">
              {selectedDev.photoUrl ? (
                <img src={selectedDev.photoUrl} alt="" className="absolute inset-0 h-full w-full object-cover object-center" />
              ) : (
                <span aria-hidden="true" className="text-base font-bold text-sun">{selectedDev.initials}</span>
              )}
            </div>

            <div className="developer-dialog-content min-w-0">
              <header className="developer-dialog-heading min-w-0">
                <h3 id="developer-modal-title" className="break-words text-lg font-bold leading-tight text-white sm:text-2xl">{selectedDev.name}</h3>
                <p className="mt-0.5 break-words text-xs font-bold leading-snug text-sun sm:text-sm">{selectedDev.role}</p>
              </header>

              <div role="group" aria-label="Developer profile sections" className="developer-dialog-controls flex flex-wrap gap-1.5">
                {DEVELOPER_PANELS.map(panel => (
                  <button
                    key={panel}
                    type="button"
                    aria-pressed={developerPanel === panel}
                    onClick={() => setDeveloperPanel(panel)}
                    className={`min-h-9 rounded-full border border-paper/25 px-2.5 text-xs font-bold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sun ${
                      developerPanel === panel ? 'bg-sun text-forest-deep' : 'text-paper hover:bg-white/10'
                    }`}
                  >
                    {panel}
                  </button>
                ))}
              </div>

              <section className="developer-dialog-section space-y-2" data-current={developerPanel === 'About'}>
                {selectedDev.quote && <blockquote className="border-l-2 border-sun pl-2 italic text-paper">“{selectedDev.quote}”</blockquote>}
                <p className="break-words text-paper/90">{selectedDev.bio}</p>
                <ul aria-label="Skills" className="flex flex-wrap gap-1.5">
                  {selectedDev.tags.map(tag => (
                    <li key={tag} className="rounded-full bg-white/10 px-2.5 py-1 text-xs font-bold text-paper">{tag}</li>
                  ))}
                </ul>
              </section>

              <section className="developer-dialog-section space-y-2" data-current={developerPanel === 'Contributions'}>
                <h4 className="font-bold text-sun">Key contributions</h4>
                <ul className="developer-dialog-contributions grid gap-1">
                  {selectedDev.contributions.map(contribution => (
                    <li key={contribution} className="flex items-start gap-2 rounded-lg bg-white/5 px-2.5 py-1 leading-[1.3] text-paper/95">
                      <CheckCircle2 size={14} className="mt-0.5 shrink-0 text-sun" aria-hidden="true" />
                      <span className="min-w-0 break-words leading-[1.3]">{contribution}</span>
                    </li>
                  ))}
                </ul>
              </section>

              <section className="developer-dialog-section flex flex-wrap gap-2" data-current={developerPanel === 'Links'} aria-label="Developer links">
                {selectedDev.email && (
                  <a href={`mailto:${selectedDev.email}`} className="flex min-h-10 min-w-0 items-center gap-2 rounded-lg px-2 font-semibold text-paper hover:bg-white/10 focus-visible:outline-2 focus-visible:outline-sun">
                    <Mail size={15} className="shrink-0" aria-hidden="true" />
                    <span className="[overflow-wrap:anywhere]">{selectedDev.email}</span>
                  </a>
                )}
                {([
                  { url: selectedDev.github, label: 'GitHub', Icon: Github },
                  { url: selectedDev.portfolioUrl, label: 'Portfolio', Icon: Globe },
                  { url: selectedDev.linkedin, label: 'LinkedIn', Icon: Linkedin },
                ]).filter(link => link.url && link.url !== '#').map(({ url, label, Icon }) => (
                  <a key={label} href={url} target="_blank" rel="noopener noreferrer" className="flex min-h-10 items-center gap-2 rounded-lg px-2.5 font-semibold text-paper hover:bg-white/10 focus-visible:outline-2 focus-visible:outline-sun">
                    <Icon size={15} aria-hidden="true" /> {label}
                  </a>
                ))}
              </section>
            </div>
          </div>
        </dialog>,
        document.body,
      )}

    </section>
  );
}
