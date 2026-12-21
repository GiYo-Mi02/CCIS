import React from 'react';
import {
  ArrowLeft,
  Ban,
  CalendarCheck,
  FileText,
  Gavel,
  Mail,
  MessageSquareWarning,
  ScrollText,
  ShieldAlert,
  UserRoundCheck,
} from 'lucide-react';

interface TermsOfServicePageProps {
  onNavigate: (tab: string) => void;
}

const sections = [
  ['acceptance', 'Acceptance of these terms'],
  ['accounts', 'Accounts and eligibility'],
  ['conduct', 'Acceptable use'],
  ['events', 'Events, tickets, and attendance'],
  ['content', 'Messages and submitted content'],
  ['availability', 'Availability and changes'],
  ['suspension', 'Suspension and enforcement'],
  ['liability', 'Disclaimers and liability'],
  ['contact', 'Questions'],
] as const;

export default function TermsOfServicePage({ onNavigate }: TermsOfServicePageProps) {
  return (
    <div className="bg-[#FAF7EA] text-stone-900">
      <header className="relative overflow-hidden bg-[#123524] text-[#FAF7EA] border-b-2 border-[#FFBC00]">
        <div className="absolute inset-0 opacity-20 bg-[radial-gradient(circle_at_top_right,#FFBC00_0,transparent_38%)]" />
        <div className="relative max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-14 md:py-20">
          <button
            type="button"
            onClick={() => onNavigate('home')}
            className="inline-flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-[#FAF7EA]/80 hover:text-[#FFBC00] transition-colors mb-8"
          >
            <ArrowLeft size={15} /> Back to CCIS Portal
          </button>

          <div className="max-w-3xl">
            <div className="inline-flex items-center gap-2 rounded-full border border-[#FFBC00]/50 bg-[#FFBC00]/10 px-3 py-1.5 text-[10px] font-bold uppercase tracking-[0.18em] text-[#FFBC00] mb-5">
              <ScrollText size={14} /> Terms and conditions of use
            </div>
            <h1 className="font-marcellus text-4xl md:text-6xl leading-tight text-white">
              Terms of Service
            </h1>
            <p className="mt-5 max-w-2xl text-sm md:text-base leading-relaxed text-[#FAF7EA]/80">
              These terms set out the rules for using the CCIS Student Council Centralized Portal, so that student services, events, and council communications stay fair, safe, and reliable for everyone.
            </p>
            <p className="mt-5 font-mono text-[10px] uppercase tracking-wider text-[#FAF7EA]/60">
              Effective and last updated: December 21, 2026
            </p>
          </div>
        </div>
      </header>

      <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-10 md:py-16">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-start">
          <aside className="lg:col-span-3 lg:sticky lg:top-24">
            <nav aria-label="Terms of service contents" className="bg-white border border-[#123524]/25 rounded-2xl p-5 shadow-xs">
              <p className="font-mono text-[10px] font-bold uppercase tracking-[0.16em] text-[#5E6E64] mb-4">On this page</p>
              <ol className="space-y-1.5">
                {sections.map(([id, label], index) => (
                  <li key={id}>
                    <a href={`#${id}`} className="flex gap-3 rounded-lg px-2 py-2 text-xs text-stone-600 hover:bg-[#123524]/5 hover:text-[#123524] transition-colors">
                      <span className="font-mono text-[#123524]/55">{String(index + 1).padStart(2, '0')}</span>
                      <span className="font-semibold">{label}</span>
                    </a>
                  </li>
                ))}
              </ol>
            </nav>
          </aside>

          <article className="lg:col-span-9 bg-white border border-[#123524]/25 rounded-3xl shadow-xs overflow-hidden">
            <div className="p-6 md:p-10 lg:p-12 space-y-12">
              <section className="rounded-2xl bg-[#123524]/4.5 border border-[#123524]/20 p-5 md:p-6">
                <div className="flex gap-4 items-start">
                  <Gavel className="text-[#123524] shrink-0 mt-0.5" size={22} />
                  <div>
                    <h2 className="font-marcellus text-xl text-[#123524]">In short</h2>
                    <p className="mt-2 text-sm leading-7 text-stone-600">
                      The portal is run by the College of Computing and Information Sciences Student Council of the University of Makati for CCIS students. Use it honestly, keep your account to yourself, respect other people, and follow university rules. The council may restrict access when these terms are broken.
                    </p>
                  </div>
                </div>
              </section>

              <TermsSection id="acceptance" icon={FileText} title="1. Acceptance of these terms">
                <p>By signing in to, registering with, or otherwise using the CCIS Student Council Centralized Portal (the “portal”), you agree to these Terms of Service and to the portal’s <a
                  className="font-bold text-[#123524] underline decoration-[#FFBC00] decoration-2 underline-offset-4"
                  href="/privacy"
                  onClick={(event) => {
                    event.preventDefault();
                    onNavigate('privacy');
                  }}
                >Privacy Policy</a>. If you do not agree, please do not use the signed-in features of the portal.</p>
                <p>Browsing the public pages, such as announcements, events, officers, and the FAQ, does not require an account. Features that need an account, such as event registration, attendance passes, messaging, and gallery submissions, are covered by these terms in full.</p>
                <p>The portal is operated by the CCIS Student Council. It is a student-council service and is used alongside, not in place of, official University of Makati systems, rules, and notices. Where these terms conflict with university policy, university policy prevails.</p>
              </TermsSection>

              <TermsSection id="accounts" icon={UserRoundCheck} title="2. Accounts and eligibility">
                <ul>
                  <li>The portal is intended for students, officers, and authorized personnel of the University of Makati College of Computing and Information Sciences. Access to some services depends on verification of your profile by council administrators.</li>
                  <li>Sign in with your own account through Google. You are responsible for keeping that account secure, and for activity carried out through it.</li>
                  <li>Provide information that is true, current, and your own, including your name, student number, program, year level, and section. Do not impersonate another person or claim a role or program you do not hold.</li>
                  <li>Your attendance QR pass and tickets are personal to you. Do not share, copy, sell, or lend them.</li>
                  <li>Tell the council promptly if you believe someone else has used your account or pass.</li>
                </ul>
              </TermsSection>

              <TermsSection id="conduct" icon={Ban} title="3. Acceptable use">
                <p>You agree not to:</p>
                <ul>
                  <li>harass, threaten, discriminate against, or abuse any student, officer, or administrator;</li>
                  <li>post or send content that is unlawful, defamatory, obscene, or that infringes another person’s rights or privacy;</li>
                  <li>register for events or record attendance on behalf of another person, or use a pass that is not yours;</li>
                  <li>try to gain access to accounts, data, or administrative tools you are not authorized to use, or bypass any security, permission, or rate limit;</li>
                  <li>probe, scan, overload, scrape, or otherwise interfere with the portal or its supporting services;</li>
                  <li>upload malware or anything intended to damage or disrupt the portal or other people’s devices; or</li>
                  <li>use the portal for advertising, solicitation, or any purpose unrelated to CCIS student services.</li>
                </ul>
                <p>If you find a security problem, please report it to the council instead of exploiting it or sharing it publicly.</p>
              </TermsSection>

              <TermsSection id="events" icon={CalendarCheck} title="4. Events, tickets, and attendance">
                <ul>
                  <li>Event registration is subject to the eligibility rules, schedule, and capacity set for each event. Registering does not guarantee a place if you do not meet those conditions.</li>
                  <li>Attendance is recorded by scanning your QR pass or ticket at the event. Records reflect the time and status captured at that scan.</li>
                  <li>Organizers may change, reschedule, or cancel an event. The portal will show updates, and may also send them by email if you have chosen to receive event notices.</li>
                  <li>Misuse of tickets or passes, such as scanning another student’s code, may lead to removal from an event or restriction of your account.</li>
                  <li>If you add your pass to Google Wallet, that feature is also governed by Google’s own terms. Removing the pass from your wallet does not delete your portal account.</li>
                </ul>
              </TermsSection>

              <TermsSection id="content" icon={MessageSquareWarning} title="5. Messages and submitted content">
                <p>You keep ownership of the messages, concerns, photographs, captions, and other material you submit. By submitting content you allow the CCIS Student Council to store, review, display, and use it as needed to run the portal and council activities, for example showing an approved gallery photo or answering a concern.</p>
                <ul>
                  <li>Only submit content you have the right to share, and that does not show other people in a way they would reasonably object to.</li>
                  <li>Messages and concerns are read by authorized council officers and administrators. Do not send passwords or payment details through them.</li>
                  <li>The council may decline, edit, hide, or remove submitted content that breaks these terms, university rules, or the law.</li>
                  <li>Council-produced content on the portal, including its text, design, logos, and images, belongs to the council or its respective owners, and may not be reused for other purposes without permission. University of Makati names and marks belong to the University.</li>
                </ul>
              </TermsSection>

              <TermsSection id="availability" icon={ShieldAlert} title="6. Availability and changes">
                <p>The portal is run by student volunteers. We work to keep it available and accurate, but we do not promise it will always be uninterrupted, error-free, or free of delays, including delivery of emails and notifications. Planned maintenance, outages of third-party providers, or heavy use during large events may affect service.</p>
                <p>Features may be added, changed, or withdrawn as council needs evolve. Do not rely on the portal as the only record of anything critical. Where something important depends on it, such as an attendance requirement, confirm with the organizers.</p>
              </TermsSection>

              <TermsSection id="suspension" icon={Gavel} title="7. Suspension and enforcement">
                <p>The council may warn, restrict, suspend, or end access to the portal, remove content, or reject a registration if it reasonably believes these terms, university rules, or the law have been broken, or to protect the portal and its users. Serious cases may be referred to the appropriate University of Makati offices.</p>
                <p>You may stop using the portal at any time. To ask for your account or personal data to be reviewed, corrected, or removed, follow the process in the Privacy Policy. Some records may need to be kept where the law or university policy requires it.</p>
              </TermsSection>

              <TermsSection id="liability" icon={ShieldAlert} title="8. Disclaimers and liability">
                <p>The portal is provided “as is” and “as available”. To the extent allowed by law, the CCIS Student Council and its officers and volunteers are not liable for indirect or consequential loss arising from use of, or inability to use, the portal, including missed events, delayed notices, or loss of data caused by events outside their reasonable control.</p>
                <p>Nothing in these terms limits any right you have under Philippine law that cannot be waived, including your rights under the Data Privacy Act of 2012.</p>
                <p>These terms are governed by the laws of the Republic of the Philippines. Concerns should first be raised with the council so they can be resolved informally, and school-related matters remain subject to University of Makati procedures.</p>
              </TermsSection>

              <TermsSection id="contact" icon={Mail} title="9. Questions">
                <p>For questions about these terms or the portal, contact the CCIS Student Council:</p>
                <div className="grid sm:grid-cols-2 gap-4 mt-5">
                  <ContactCard title="CCIS Student Council" email="umakccissc@umak.edu.ph" detail="Portal, account, and council-service concerns" />
                  <ContactCard title="UMak Data Protection Office" email="dprms@umak.edu.ph" detail="Formal privacy and data-subject concerns" />
                </div>
              </TermsSection>

              <section className="border-t border-[#123524]/20 pt-8 text-xs leading-6 text-stone-500">
                <h2 className="font-marcellus text-lg text-[#123524]">Changes to these terms</h2>
                <p className="mt-2">These terms may be updated when portal features, university policy, or legal requirements change. The updated date at the top of this page shows the latest revision. Continued use of the portal after a change means you accept the updated terms.</p>
              </section>
            </div>
          </article>
        </div>
      </main>
    </div>
  );
}

function TermsSection({ id, icon: Icon, title, children }: {
  id: string;
  icon: React.ComponentType<{ size?: number; className?: string }>;
  title: string;
  children: React.ReactNode;
}) {
  return (
    <section id={id} className="scroll-mt-24">
      <div className="flex items-center gap-3 mb-4">
        <span className="w-9 h-9 rounded-xl bg-[#123524] text-[#FFBC00] flex items-center justify-center shrink-0">
          <Icon size={18} />
        </span>
        <h2 className="font-marcellus text-2xl text-[#123524]">{title}</h2>
      </div>
      <div className="space-y-4 text-sm leading-7 text-stone-600 [&_strong]:text-stone-800 [&_ul]:space-y-2 [&_ul]:pl-5 [&_li]:list-disc [&_li]:marker:text-[#FFBC00]">
        {children}
      </div>
    </section>
  );
}

function ContactCard({ title, email, detail }: { title: string; email: string; detail: string }) {
  return (
    <div className="rounded-2xl border border-[#123524]/25 bg-[#FAF7EA] p-4">
      <p className="font-bold text-[#123524]">{title}</p>
      <p className="text-xs text-stone-500 mt-1">{detail}</p>
      <a className="inline-flex mt-3 font-mono text-xs font-bold text-[#123524] hover:underline" href={`mailto:${email}`}>{email}</a>
    </div>
  );
}
