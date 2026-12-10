/**
 * Who sits on which level of an org chart. Kept free of imports so it is easy to test.
 *
 *   Committee: the head, then the co-heads, then everyone else.
 *   Executive Board: the chairperson or president, then the vice chairpersons, then the rest.
 */
export const isCoHead = (role: string): boolean => /\bco[\s-]?head\b/i.test(role);

export function tierCommittee<T extends { role: string }>(members: readonly T[]): { coHeads: T[]; others: T[] } {
  return { coHeads: members.filter(member => isCoHead(member.role)), others: members.filter(member => !isCoHead(member.role)) };
}

export function tierExecBoard<T extends { position: string }>(board: readonly T[]): { head: T[]; vice: T[]; rest: T[] } {
  const text = (officer: T) => officer.position.toLowerCase();
  const vice = board.filter(officer => /\bvice\b/.test(text(officer)));
  const head = board.filter(officer => !vice.includes(officer) && /chairperson|chairman|chairwoman|president/.test(text(officer)));
  return { head, vice, rest: board.filter(officer => !vice.includes(officer) && !head.includes(officer)) };
}

export interface HeadSource {
  name: string;
  position: string;
  photoUrl?: string | null;
  term?: string | null;
  organization?: string | null;
  /** The committee the officer is attached to in the officer list, by its name. */
  committee?: string | null;
}
export interface CommitteeHead { name: string; role?: string; photoUrl: string | null }

/** The Student Welfare Committee is led by every Year Level Representative, so it has no single head. */
export const WELFARE_SLUG = 'welfare';

const plain = (text: string) => text.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
const isCouncil = (officer: HeadSource) => !officer.organization || officer.organization === 'Student Council';
const isYearRep = (position: string) => /representative|year rep/i.test(position);
const yearLevel = (position: string): number => {
  const text = position.toLowerCase();
  if (/1st|first/.test(text)) return 1;
  if (/2nd|second/.test(text)) return 2;
  if (/3rd|third/.test(text)) return 3;
  if (/4th|fourth/.test(text)) return 4;
  return 99;
};

/**
 * Who heads a committee. The head named on the committee is looked up among the officers by name
 * (an executive can head a committee too, so the name is the link); when no head is named, the
 * officers attached to the committee in the officer list are its heads; the Student Welfare
 * Committee is headed by all the Year Level Representatives of the latest term.
 * `officers` must be the active ones.
 */
export function committeeHeads(
  committee: { slug: string; name: string; head?: string | null },
  officers: readonly HeadSource[],
): CommitteeHead[] {
  const council = officers.filter(isCouncil);
  const latest = council.map(officer => officer.term ?? '').sort().pop() ?? '';
  if (committee.slug === WELFARE_SLUG) {
    return council
      .filter(officer => (officer.term ?? '') === latest && isYearRep(officer.position))
      .sort((a, b) => yearLevel(a.position) - yearLevel(b.position))
      .map(officer => ({ name: officer.name, role: officer.position, photoUrl: officer.photoUrl || null }));
  }
  const headName = committee.head?.trim();
  if (headName) {
    const sameName = officers.filter(officer => plain(officer.name) === plain(headName));
    const officer = sameName.find(candidate => (candidate.term ?? '') === latest) ?? sameName[0];
    return [{ name: headName, photoUrl: officer?.photoUrl || null }];
  }
  return council
    .filter(officer => (officer.term ?? '') === latest && officer.committee === committee.name && /head/i.test(officer.position))
    .map(officer => ({ name: officer.name, photoUrl: officer.photoUrl || null }));
}
