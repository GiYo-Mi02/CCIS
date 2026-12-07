import React from 'react';
import { BookOpen, Building2, GraduationCap, Landmark, Scale, Sparkles } from 'lucide-react';
import { PillLink, type FloatItem } from '../home/Decor';
import { AboutSection, NumberedList, VisionMissionBand } from './parts';

/** The university's campus photograph: a versioned 1600px WebP of the original campus JPEG (kept). */
const UMAK_CAMPUS = { src: '/images/about/umak-campus.57b76176.webp', width: 1600, height: 592 };
const UMAK_ABOUT_URL = 'https://www.umak.edu.ph/about/';

const VALUES = [
  { letter: 'R', word: 'Resilience', line: 'Adaptability and steadfastness in times of crisis.' },
  { letter: 'I', word: 'Innovativeness', line: 'Pioneering creative solutions and progressive education.' },
  { letter: 'S', word: 'Social Responsibility', line: 'Commitment to community upliftment and ethical service.' },
  { letter: 'E', word: 'Excellence', line: 'Setting benchmarks in academic and professional standards.' },
];

const GOALS = [
  { text: 'Become the builder of sectoral and industry practitioners and leaders.' },
  { text: 'Produce impactful research and sustainable extension services for community growth.' },
  { text: 'Excel in UMak–distinct, glocal professional and skills-based programs.' },
  { text: 'Adhere to the principles of good governance and public service.' },
];

const FACTS = [
  { label: 'Students', text: 'Tens of thousands of regular college, senior high, and graduate students.' },
  { label: 'Operations', text: 'Features numerous programs granted with COPC (Certificate of Program Compliance) and hundreds of academic and administrative employees.' },
  { label: 'Programs', text: 'All programs are recognized by the Commission on Higher Education (CHED).' },
  { label: 'Governance & Leadership', text: 'Managed by a Board of Regents and an Executive Committee, led by the University President.' },
  { label: 'UMak Hymn', text: 'Focuses on the pride of Makati and the role of students as future builders of the land.' },
  { label: 'Makati March', text: 'A song dedicated to the city of Makati, its progress, and the spirit of its people.' },
];

// Top-right items sit beside a section's heading (lg and up); gutter items wait for 1400px.
const OVERVIEW_DECOR: readonly FloatItem[] = [
  { kind: 'doodle', icon: Building2, size: 36, rotate: 8, className: 'right-[12%] top-[4%]', motion: 'float', from: 'lg' },
  { kind: 'logo', tool: 'html', size: 'sm', className: 'left-[2.5%] bottom-[16%]', delay: '0.9s', from: 'wide' },
];
const BAND_DECOR: readonly FloatItem[] = [
  { kind: 'doodle', icon: GraduationCap, size: 40, rotate: -10, className: 'right-[16%] top-[9%]', motion: 'float', from: 'lg' },
  { kind: 'doodle', icon: Sparkles, size: 28, rotate: 12, className: 'left-[48%] top-[10%]', from: 'lg' },
];
const VALUES_DECOR: readonly FloatItem[] = [
  { kind: 'logo', tool: 'mysql', className: 'right-[12%] top-[6%]', delay: '0.5s', from: 'lg' },
  { kind: 'doodle', icon: Scale, size: 34, rotate: -8, className: 'left-[2.5%] bottom-[14%]', motion: 'float', from: 'wide' },
];
const FACTS_DECOR: readonly FloatItem[] = [
  { kind: 'doodle', icon: Landmark, size: 36, rotate: 10, className: 'right-[12%] top-[6%]', motion: 'float', from: 'lg' },
  { kind: 'doodle', icon: BookOpen, size: 30, rotate: -12, className: 'left-[2.5%] bottom-[14%]', from: 'wide' },
];

/** The University of Makati, in its own navy and yellow (the page's data-theme="umak" scope). */
export default function UmakSection() {
  return (
    <>
      <AboutSection id="umak-overview" title="Overview and philosophy" decor={OVERVIEW_DECOR}>
        <div className="group overflow-hidden rounded-blob bg-mint shadow-soft">
          <img
            src={UMAK_CAMPUS.src}
            alt="University of Makati campus"
            width={UMAK_CAMPUS.width}
            height={UMAK_CAMPUS.height}
            decoding="async"
            className="aspect-16/7 w-full object-cover transition-transform duration-500 ease-out group-hover:scale-[1.03] sm:aspect-1600/592"
          />
        </div>
        <div className="mt-10 grid grid-cols-1 items-start gap-10 lg:grid-cols-2 lg:gap-16">
          <div className="space-y-4 text-[0.9375rem] leading-relaxed text-ink-soft sm:text-base">
            <p>
              The <strong className="font-bold text-ink">University of Makati (UMak)</strong> is the public university of the City of Makati. Its core mandate is to serve the children of less privileged citizens of Makati, enabling them to participate in and benefit from the city's economic progress.
            </p>
            <p>
              Located in the heart of Makati City, the University of Makati provides premier education, modern academic laboratories, and holistic youth leadership development.
            </p>
            <p>Founding: Established in 1972 as the Makati Polytechnic Community College.</p>
            <PillLink href={UMAK_ABOUT_URL} className="mt-3">Visit Official Website</PillLink>
          </div>
          <figure className="rounded-blob bg-card p-7 shadow-soft ring-1 ring-line sm:p-9">
            <blockquote className="font-display text-[1.5rem] font-bold leading-snug text-ink sm:text-[2rem]">
              “We must never forget who we are, whom we are for, and what we have to do for those for whom we are.”
            </blockquote>
            <figcaption className="mt-5 text-sm font-semibold text-ink-soft">Institutional philosophy</figcaption>
          </figure>
        </div>
      </AboutSection>

      <VisionMissionBand
        id="umak-vision-mission"
        decor={BAND_DECOR}
        vision="To be a premier globally recognized local university where integrated and sustainable quality education translates to social equity and excellence."
        mission="To develop resilient, innovative, socially responsible, and excellent industry-ready practitioners and leaders through instruction, research, extension, and production; and to nurture highly competent and committed human resources."
      />

      <AboutSection id="umak-values" title="Core values (R.I.S.E.)" decor={VALUES_DECOR}>
        <div className="grid grid-cols-1 gap-12 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)] lg:gap-16">
          <dl className="grid grid-cols-1 gap-x-8 gap-y-8 sm:grid-cols-2">
            {VALUES.map(value => (
              <div key={value.word} className="flex items-start gap-5">
                <dt aria-hidden="true" className="font-display text-[4.5rem] font-bold leading-[0.8] text-forest sm:text-[5.5rem]">
                  {value.letter}
                </dt>
                <dd className="pt-1">
                  <strong className="block font-display text-xl font-bold text-ink">{value.word}</strong>
                  <span className="mt-1.5 block text-[0.9375rem] leading-relaxed text-ink-soft">{value.line}</span>
                </dd>
              </div>
            ))}
          </dl>
          <div className="rounded-blob bg-card p-7 shadow-soft ring-1 ring-line sm:p-9">
            <h3 className="font-display text-[1.5rem] font-bold text-ink">Institutional goals</h3>
            <div className="mt-6">
              <NumberedList items={GOALS} />
            </div>
          </div>
        </div>
      </AboutSection>

      <AboutSection id="umak-facts" title="Facts, governance and songs" decor={FACTS_DECOR}>
        <div className="overflow-hidden rounded-blob bg-card shadow-soft ring-1 ring-line">
          <dl className="divide-y divide-line">
            {FACTS.map(fact => (
              <div key={fact.label} className="grid grid-cols-1 gap-1.5 px-7 py-5 sm:grid-cols-[14rem_minmax(0,1fr)] sm:gap-8 sm:px-9">
                <dt className="font-display text-[1.0625rem] font-bold text-ink">{fact.label}</dt>
                <dd className="text-[0.9375rem] leading-relaxed text-ink-soft sm:text-base">{fact.text}</dd>
              </div>
            ))}
          </dl>
          <div className="flex flex-col items-start gap-4 bg-sun-soft px-7 py-6 sm:flex-row sm:items-center sm:justify-between sm:px-9">
            <p className="max-w-2xl text-[0.9375rem] leading-relaxed text-ink">
              The institution is registered as a trademark of the University of Makati (Philippines). For official inquiries or specific policy documents, visit the official website.
            </p>
            <PillLink href={UMAK_ABOUT_URL} tone="paper" className="shrink-0">umak.edu.ph/about</PillLink>
          </div>
        </div>
      </AboutSection>
    </>
  );
}
