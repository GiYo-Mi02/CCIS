const key = (name: string) => name.trim().toLowerCase();

/** The names in a pasted list that are not in the committee yet, and how many were repeats. */
export function newNames(text: string, existing: string[]): { names: string[]; repeated: number } {
  const seen = new Set(existing.map(key));
  const names: string[] = [];
  let repeated = 0;
  for (const line of text.split(/\r?\n/)) {
    // The first spreadsheet column, without a list number or bullet in front of it.
    const name = line.split('\t')[0].replace(/^\s*(?:\d+[.)]|[-*•])\s+/, '').replace(/\s+/g, ' ').trim().slice(0, 120);
    if (!name) continue;
    if (seen.has(key(name))) {
      repeated += 1;
      continue;
    }
    seen.add(key(name));
    names.push(name);
  }
  return { names, repeated };
}
