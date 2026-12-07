import { HOME_MEDIA } from '../home/media';
import type { Officer } from '../../types';

export type AboutSubTab = 'umak' | 'college' | 'org';

export interface StudentOrgMeta {
  id: string;
  dbOrgName: string;
  name: string;
  shortName: string;
  /** Small hashed WebP (public/images/home); the large originals stay in public/images. */
  logo: string;
  /** The logo is a full circle on a dark square: shown clipped to its circle. */
  logoRound?: boolean;
  tagline?: string;
  missionQuote: string;
  overview: string;
  description: string;
  functionsHeading: string;
  functions: { title: string; desc: string }[];
  theme: {
    primary: string;
    accent: string;
    onPrimary: string;
    heading: string;
  };
}

const [ORG_CCIS, ORG_CS, ORG_SIC] = HOME_MEDIA.orgs;

export const STUDENT_ORGS: StudentOrgMeta[] = [
  {
    id: 'council',
    dbOrgName: 'Student Council',
    name: 'CCIS Student Council',
    shortName: 'Student Council',
    logo: ORG_CCIS.src,
    tagline: 'Code, Create, Connect',
    description: 'The supreme student governing body of the College of Computing and Information Sciences.',
    missionQuote: '"We strive to foster a safe, inclusive computing atmosphere where tech service meets dynamic leadership."',
    overview: 'The College of Computing and Information Sciences (CCIS) Student Council serves as the supreme student governing body. Our vision unites tech-pioneering action with compassionate human advocacy. We operate not just as organizers, but as builders—collaborating through modern engineering practices to craft systems, provide learning support, and amplify student voices.',
    functionsHeading: 'What the council does',
    functions: [
      { title: 'Student Advocacy', desc: 'Represent the entire CCIS student body in administrative dialogue and university affairs.' },
      { title: 'Academic & Tech Enablement', desc: 'Organize college-wide academic tutorials, competitive bootcamps, and technical workshop series.' },
      { title: 'Welfare & Engagement', desc: 'Execute sportsfests, creative showcases, and student welfare initiatives.' },
      { title: 'Digital Governance', desc: 'Build, scale, and maintain digital platforms for automated event tracking and concerns resolution.' }
    ],
    theme: {
      primary: '#123524',
      accent: '#FFBC00',
      onPrimary: '#FFFFFF',
      heading: '#123524'
    }
  },
  {
    id: 'compsoc',
    dbOrgName: 'Computer Society',
    name: 'Computer Society',
    shortName: 'ComSoc',
    logo: ORG_CS.src,
    description: 'The official academic organization focused on software engineering, competitive programming, and modern development workflows.',
    missionQuote: '"Empowering future developers, engineers, and researchers to innovate, build, and lead in the digital era."',
    overview: 'The Computer Society is the official local academic organization dedicated to fostering coding competency and software engineering skills. We serve as a sandbox for aspiring developers, system architects, and technology enthusiasts who want to build cool things, participate in hackathons, and learn cutting-edge workflows.',
    functionsHeading: 'What ComSoc does',
    functions: [
      { title: 'Technical Training', desc: 'Provide hands-on workshops in software development, cloud computing, and database management.' },
      { title: 'Peer-to-Peer Study', desc: 'Organize peer-to-peer programming study groups and coding hackathons.' },
      { title: 'Industry Networking', desc: 'Collaborate with industry professionals to offer guest lectures and career guidance.' },
      { title: 'Contest Preparation', desc: 'Support student developers in buildathons, hacking events, and algorithmic programming contests.' }
    ],
    theme: {
      primary: '#123524',
      accent: '#FFBC00',
      onPrimary: '#FFFFFF',
      heading: '#123524'
    }
  },
  {
    id: 'sic',
    dbOrgName: 'Society of Innovative Computing',
    name: 'Society of Innovative Computing',
    shortName: 'UMak SIC',
    logo: ORG_SIC.src,
    logoRound: true,
    tagline: 'Innovate. Collaborate. Grow.',
    description: 'A peer-driven CCIS organization developing computing knowledge, skills, and experience through mentorship, collaborative projects, research, and continuous learning.',
    missionQuote: '"Students grow best through one another."',
    overview: 'UMak Society of Innovative Computing (UMak SIC) is a student-led academic and professional organization under the College of Computing and Information Sciences (CCIS) at the University of Makati. Founded on the belief that students grow best through one another, SIC creates a peer-driven environment where computing knowledge, skills, and experience are developed in ways that are hands-on, research-oriented, and innovative—through mentorship, collaborative projects, and a culture of continuous learning. SIC assists and equips not just competent students but collaborative innovators ready to make a meaningful mark in the computing field.',
    functionsHeading: 'What UMak SIC values',
    functions: [
      { title: 'Innovation', desc: 'Pursue creative, forward-thinking approaches that push the boundaries of computing science and technology.' },
      { title: 'Collaboration', desc: 'Build a thriving, inclusive community through peer mentorship, shared learning, and collective effort across all levels.' },
      { title: 'Excellence', desc: 'Commit to the highest standards in every project, program, research output, and professional interaction.' },
      { title: 'Integrity', desc: 'Act with honesty, transparency, and accountability while respecting intellectual property and ethical responsibilities.' },
      { title: 'Growth', desc: 'Embrace continuous learning and self-improvement, empowering every member to develop to their full potential.' },
      { title: 'Social Responsibility', desc: 'Apply computing knowledge purposefully and ethically to create meaningful, lasting impact for the broader community.' }
    ],
    theme: {
      primary: '#10B982',
      accent: '#00FFFF',
      onPrimary: '#052E2B',
      heading: '#065F46'
    }
  }
];

export const ACADEMIC_YEARS = ['2026-2027', '2025-2026', '2024-2025'] as const;

export const getExecBoardRank = (position: string) => {
  const pos = position.toLowerCase().replace(/\s+/g, ' ').trim();
  if (pos.includes('chairperson') || pos.includes('president')) return 1;
  if (pos.includes('vice chairperson') || pos.includes('vice president') || pos.includes('vp')) return 2;
  if (pos.includes('secretary')) return 3;
  if (pos.includes('treasurer')) return 4;
  if (pos.includes('auditor')) return 5;
  if (pos.includes('public information officer') || pos.includes('pio') || pos.includes('public relations officer') || pos.includes('pro')) return 6;
  if (pos.includes('business manager')) return 7;
  return 8;
};

export const getYearLevel = (position: string) => {
  const pos = position.toLowerCase().trim();
  if (pos.includes('1st') || pos.includes('first')) return 1;
  if (pos.includes('2nd') || pos.includes('second')) return 2;
  if (pos.includes('3rd') || pos.includes('third')) return 3;
  if (pos.includes('4th') || pos.includes('fourth')) return 4;
  return 99;
};

const EXEC_BOARD_ROLES = ['chairperson', 'president', 'vice chairperson', 'vice president', 'secretary', 'treasurer', 'auditor', 'public information officer', 'pio', 'pro', 'public relations officer', 'business manager'];

const isYearRepresentative = (position: string) => {
  const pos = position.toLowerCase();
  return pos.includes('year representative') || pos.includes('year rep') || pos.includes('representative');
};

/** Splits one organization's officers for a term into the three groups the directory shows. */
export function groupOfficers(officers: Officer[]) {
  const execBoard = officers.filter(o => {
    const pos = o.position.toLowerCase().replace(/\s+/g, ' ').trim();
    if (isYearRepresentative(pos)) return false;
    const isExecCommittee = o.committee === 'Executive Board';
    const isExecRole = EXEC_BOARD_ROLES.some(r =>
      pos === r ||
      pos.includes(r) ||
      pos.includes('president') ||
      pos.includes('chairperson') ||
      pos.includes('secretary') ||
      pos.includes('treasurer') ||
      pos.includes('auditor') ||
      pos.includes('pio') ||
      pos.includes('pro') ||
      pos.includes('business manager')
    );
    return isExecCommittee || isExecRole;
  }).sort((a, b) => {
    if (a.order && b.order && a.order !== b.order) return a.order - b.order;
    return getExecBoardRank(a.position) - getExecBoardRank(b.position);
  });

  const inExec = (o: Officer) => execBoard.some(e => e.id === o.id);
  const yearReps = officers
    .filter(o => !inExec(o) && isYearRepresentative(o.position))
    .sort((a, b) => getYearLevel(a.position) - getYearLevel(b.position));
  const committeeHeads = officers.filter(o => !inExec(o) && !isYearRepresentative(o.position) && o.committee !== 'Executive Board');
  const otherOfficers = officers.filter(o =>
    !inExec(o) && !yearReps.some(y => y.id === o.id) && !committeeHeads.some(c => c.id === o.id)
  );

  return { execBoard, yearReps, execom: [...committeeHeads, ...otherOfficers] };
}

export const initialsOf = (name: string) =>
  name.split(' ').filter(Boolean).map(n => n[0]).join('').slice(0, 3);
