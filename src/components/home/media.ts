/**
 * Home page photographs and logos. All are local, optimized WebP files with content-hashed names
 * (served with a one-year immutable cache), cropped from the council's own gallery and officer
 * photographs. To swap one: optimize the new file to the same size, give it a new hash, and update
 * the path here.
 */
export const HOME_MEDIA = {
  // The hero's four event photographs live in heroMomentsStore.ts (edited in the admin console).
  // Other Student Council officers for the community card (no one appears twice on the page).
  council: [
    '/images/home/council-1.491ce987.webp',
    '/images/home/council-2.f6a33c2d.webp',
    '/images/home/council-3.e53d0f54.webp',
    '/images/home/council-4.ea874db8.webp',
    '/images/home/council-5.92b48aca.webp',
  ],
  aitechAudience: { src: '/images/home/aitech-audience.55b212e7.webp', width: 1400, height: 564 },
  hackathonTeam: { src: '/images/home/hackathon-team.6780d7dc.webp', width: 1200, height: 408 },
  orgs: [
    { src: '/images/home/org-ccis.9f7dcccd.webp', name: 'CCIS Student Council' },
    { src: '/images/home/org-cs.bec4b279.webp', name: 'Computer Society' },
    { src: '/images/home/org-sic.b4b12881.webp', name: 'UMak Society of Innovative Computing' },
  ],
  sealUmak: '/images/home/seal-umak.080b492d.webp',
  sealCcis: '/images/home/seal-ccis.5ac4683e.webp',
} as const;
