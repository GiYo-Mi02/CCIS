import React from 'react';
import { AppWindow, Binary, Code2, Database, Lightbulb, Network, Router, Terminal, type LucideIcon } from 'lucide-react';
import { DiscPhoto, type FloatItem } from '../home/Decor';
import { HOME_MEDIA } from '../home/media';
import { AboutSection, NumberedList, VisionMissionBand } from './parts';
import CollegeMoments from './CollegeMoments';

const FUNCTIONS = [
  { text: 'Develop, implement and revise IT Education Programs.' },
  { text: 'Subject IT Programs to recognition and accreditation.' },
  { text: 'Provide creativity and development programs.' },
  { text: 'Engage in IT and Computer Science research.' },
  { text: 'Promote ICT literacy through community service.' },
  { text: 'Establish linkages and networking with industry.' },
  { text: 'Provide administrative services to stakeholders.' },
  { text: 'Engage in curricular and extra-curricular endeavors.' },
];

const VALUES = [
  { word: 'God Fearing', line: 'Reverence and moral uprightness.' },
  { word: 'Industry', line: 'Diligence in pursuing tasks.' },
  { word: 'Fortitude', line: 'Courage and strength in character.' },
  { word: 'Trustworthy', line: 'Deserving of confidence.' },
  { word: 'Creativity', line: 'Ability to make new ideas and innovative solutions.' },
];

const PROGRAM_GROUPS: Array<{ title: string; programs: Array<{ name: string; icon: LucideIcon; tone: string }> }> = [
  {
    title: 'Baccalaureate Programs',
    programs: [
      { name: 'B.S. in Information Technology (INS Track)', icon: Network, tone: 'bg-sun text-forest-deep' },
      { name: 'B.S. in Computer Science (CDS Track)', icon: Database, tone: 'bg-leaf text-white' },
      { name: 'B.S. in Computer Science (AppDev Track)', icon: Code2, tone: 'bg-forest text-sun' },
    ],
  },
  {
    title: 'Non-Baccalaureate Programs',
    programs: [
      { name: 'Diploma in Application Development', icon: AppWindow, tone: 'bg-sun text-forest-deep' },
      { name: 'Diploma in Computer Network Administration', icon: Router, tone: 'bg-leaf text-white' },
    ],
  },
];

// Top-right items sit beside a section's heading (lg and up); gutter items wait for 1400px.
const WELCOME_DECOR: readonly FloatItem[] = [
  { kind: 'logo', tool: 'javascript', className: 'right-[2.5%] top-[10%]', delay: '0.6s', from: 'wide' },
  { kind: 'doodle', icon: Terminal, size: 34, rotate: -10, className: 'left-[2.5%] bottom-[14%]', motion: 'float', from: 'wide' },
];
const BAND_DECOR: readonly FloatItem[] = [
  { kind: 'doodle', icon: Binary, size: 40, rotate: 10, className: 'right-[16%] top-[9%]', motion: 'float', from: 'lg' },
  { kind: 'doodle', icon: Lightbulb, size: 30, rotate: -12, className: 'left-[48%] top-[10%]', from: 'lg' },
];
const VALUES_DECOR: readonly FloatItem[] = [
  { kind: 'logo', tool: 'cplusplus', className: 'right-[14%] top-[10%]', delay: '0.3s', from: 'lg' },
  { kind: 'logo', tool: 'linux', size: 'sm', className: 'right-[2.5%] bottom-[16%]', delay: '1.2s', from: 'wide' },
];
const PROGRAMS_DECOR: readonly FloatItem[] = [
  { kind: 'doodle', icon: Code2, size: 34, rotate: 12, className: 'right-[12%] top-[6%]', motion: 'float', from: 'lg' },
  { kind: 'logo', tool: 'github', size: 'sm', className: 'left-[2.5%] bottom-[16%]', delay: '0.8s', from: 'wide' },
];

/** The College of Computing and Information Sciences, in the council's green and gold. */
export default function CollegeSection() {
  return (
    <>
      <AboutSection
        id="college-welcome"
        title="Welcome to College of Computing and Information Sciences!"
        decor={WELCOME_DECOR}
        lead="The College of Computing and Information Sciences (CCIS) is the leading college in ICT education programs of the university by providing competitive, relevant and functional IT Curriculum responsive to the needs of the industrial and business organizations. The college has the following functions:"
      >
        <div className="grid grid-cols-1 items-center gap-12 lg:grid-cols-[minmax(0,1fr)_auto] lg:gap-16">
          <NumberedList items={FUNCTIONS} columns={2} />
          <DiscPhoto
            src={HOME_MEDIA.hackathonTeam.src}
            alt="A CCIS student team at a hackathon"
            size={HOME_MEDIA.hackathonTeam.height}
            sizeClass="mx-auto h-56 w-56 sm:h-64 sm:w-64 lg:h-72 lg:w-72"
            tone="leaf"
            offset="right"
          />
        </div>
      </AboutSection>

      <VisionMissionBand
        id="college-vision-mission"
        decor={BAND_DECOR}
        vision="The college envisions to lead in the development of excellent professionals and champions of social equity in the global field of computing and information sciences."
        mission="Guided by its vision, the college produces practitioners and leaders in computing and information sciences who are resilient, industry-ready, and socially responsible through innovative curriculum design and dynamic delivery systems."
      />

      <AboutSection id="college-values" title="Core values" decor={VALUES_DECOR}>
        <dl className="grid grid-cols-1 gap-x-10 gap-y-8 sm:grid-cols-2 lg:grid-cols-5">
          {VALUES.map((value, index) => (
            <div key={value.word}>
              <dt className="font-display text-[2rem] font-bold leading-none text-forest sm:text-[2.375rem] lg:text-[2rem] xl:text-[2.375rem]">
                {value.word}
              </dt>
              <dd className="mt-3 text-[0.9375rem] leading-relaxed text-ink-soft">
                <span aria-hidden="true" className="mr-2 font-display font-bold text-ink">{String(index + 1).padStart(2, '0')}</span>
                {value.line}
              </dd>
            </div>
          ))}
        </dl>
      </AboutSection>

      <CollegeMoments />

      <AboutSection id="college-programs" title="Program offerings" decor={PROGRAMS_DECOR}>
        <div className="space-y-10">
          {PROGRAM_GROUPS.map(group => (
            <div key={group.title}>
              <h3 className="font-display text-[1.375rem] font-bold text-ink">{group.title}</h3>
              <ul className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
                {group.programs.map(program => (
                  <li key={program.name} className="flex items-center gap-4 rounded-[1.75rem] bg-card p-5 shadow-soft ring-1 ring-line">
                    <span aria-hidden="true" className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl ${program.tone}`}>
                      <program.icon size={24} strokeWidth={2} />
                    </span>
                    <span className="text-[0.9375rem] font-bold leading-snug text-ink">{program.name}</span>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      </AboutSection>
    </>
  );
}
