---
version: 1
slug: "src-app-tsx"
primary_target: "src/App.tsx"
related_targets: ["src/components/NavBar.tsx","src/components/Hero.tsx","src/components/Footer.tsx"]
---

# Surface brief: the CCIS site (all surfaces, one world)

Scope and mode: Persuade for the public front door (home, About, events); Read for Announcements, FAQ, Privacy, Bukas Kaban reports; Experience for Gallery and Patch; Operate for event registration, account, chat and the admin dashboard. One world governs everything. Operate screens take only its type, palette, density and one signature move, never its layout or controls.

Audience, job, action: a CCIS student on a phone, between classes. Job: see what the council has posted, reserve an event slot, show the QR, message the council. Primary action on the front door: reach the bulletin and events. Proof and content: real data only (officers, events, gallery, Patch, reports, FAQ). No invented statistics. Words: every existing string stays; the only permitted copy changes are the typo "Announcemet", the footer email shown once, and emoji replaced by icons. Placeholder labels in the picked sketch ("NOW BOARDING", "RESERVE A SLOT", "NEW", "OPEN") are NOT shipped; real labels come from existing strings.

Constraints: green #123524 and gold #FFBC00 are fixed. Seal, logos and the tagline are fixed. Image budgets per AGENTS.md. No one-sided accent bars, no label above a heading, no hard offset shadows, no emoji.

## Direction contract

Revised 2026-12-06: the owner rejected the Campus Signboard and pointed to playful ed-tech landing pages (round photo discs, line doodles, a deep programs band, a gold closing band) as the vision, scoped to the college only.

THESIS: Campus Playground. A warm, friendly college front door where real CCIS people sit on round colour discs, line doodles of computing things float on the cream ground, and every block is a soft rounded card. It is the college's own, never a kids' template: green and gold instead of violet, real officers and real hackathons, real program names.

OWN-WORLD: Cream ground (#FAF7EA), deep council green #123524 for the bold bands, gold #FFBC00 and leaf green #2E9D5B for the discs behind photographs, mint and pale gold tints for light cards, white cards for reading. Fraunces at full softness for headings; Plus Jakarta Sans for reading and UI; JetBrains Mono for codes. One button shape: a pill with its arrow in a round disc. Hover: cards lift 2px, photographs zoom 1.03 in their frame, the arrow disc slides.

STORY: In one viewport a student sees the tagline, the college, "Explore bulletins" and two council officers with two real facts (5 program offerings, est. 1972). Scrolling: the five programs on the green band, every portal destination as a card, Our Events as a split photo card, the bulletin and calendar, the officers and organizations, FAQ, the developers, and the gold Officer Helpdesk band.

FORM: Campus Playground (owner's reference, Dec 2026). Supersedes Campus Signboard.

MEDIA: home photographs are cropped from the council's own officer and gallery photographs, optimized to hashed WebP under public/images/home (registry: src/components/home/media.ts), served with a one-year immutable cache.

## Unresolved decisions
- Whether the hero portraits and council avatars should come from the officers table each academic year instead of static files.
- Restyling the inner pages (About, Bulletin, Events, Gallery, Bukas Kaban, Patch, Account) into the same world: next checkpoint.
- The FAQ test still asks for a left accent bar, which this direction (and the previous one) rejects; the test needs the owner's call.
