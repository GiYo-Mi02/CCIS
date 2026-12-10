/** Pairs picture files with committee members by file name. Kept free of any imports so it is easy to test. */
export interface PhotoPerson { id: string; full_name: string }
export type PhotoMatch<F extends { name: string }> =
  | { file: F; status: 'matched'; member: PhotoPerson }
  | { file: F; status: 'none' }
  | { file: F; status: 'several'; options: PhotoPerson[] };

/** Lower case, accents removed, only letters and digits, one-letter initials dropped. */
export function nameWords(text: string): string[] {
  return text.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ').split(' ').filter(word => word.length > 1);
}

/**
 * Pairs picture files with members by file name: "Justin Maulion.jpg" belongs to "Justin Dhey C. Maulion"
 * when every word of the file name is in the member's name and nobody else fits. A name that fits
 * several people is left for staff to choose; one that fits nobody is reported.
 */
export function matchPhotos<F extends { name: string }>(files: readonly F[], members: readonly PhotoPerson[]): PhotoMatch<F>[] {
  const people = members.map(member => ({ member, words: new Set(nameWords(member.full_name)) }));
  return files.map(file => {
    const wanted = nameWords(file.name.replace(/\.[a-z0-9]{2,5}$/i, ''));
    if (wanted.length === 0) return { file, status: 'none' as const };
    const fits = people.filter(person => wanted.every(word => person.words.has(word)));
    if (fits.length === 1) return { file, status: 'matched' as const, member: fits[0].member };
    if (fits.length === 0) return { file, status: 'none' as const };
    const exact = fits.filter(person => person.words.size === wanted.length);
    if (exact.length === 1) return { file, status: 'matched' as const, member: exact[0].member };
    return { file, status: 'several' as const, options: fits.map(person => person.member) };
  });
}
