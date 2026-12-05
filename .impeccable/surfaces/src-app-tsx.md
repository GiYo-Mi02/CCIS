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

THESIS: The whole site is the college building's wayfinding directory: every destination is a sign with a code, a name, an arrow and a live state. It refuses the template of a hero over a row of equal cards.

OWN-WORLD: Enamel sign panels in CCIS green #123524 on deep green #0B2116, reflective gold #FFBC00 lettering and arrows, warm off-white #F4F1E6 plates for reading. Heavy condensed sign lettering (self-hosted), uppercase and tracked, with a plain sans for reading text. Round pictogram discs drawn from lucide icons, destination codes, thin full-border panel frames. Capacity is drawn as filled and open cells. State is read as illumination: lit means open or new, dimmed means full or closed; never a coloured badge. Recognizable with all content removed by the panel frames, arrows and cell rows.

STORY: In one viewport a student understands this is the official council site, sees the next thing to do, and knows where everything lives. They tap the lead sign for the bulletin, reach events by sign, reserve a slot and later show their QR. Officers meet the same sign grammar at higher density in the dashboard.

FIRST VIEWPORT: At 390 by 844. A top plate holds both seals and the university wordmark. Below it the lead sign spans the width: the tagline "Code. Create. Connect." at sign scale with "Connect." in gold, the existing hero sentence beneath it, and a full-width gold primary action (the existing "EXPLORE BULLETINS") with an arrow, with the existing secondary action ("About the Council") as an outlined plate. Under the lead sign the destinations stack as signs, each with a pictogram disc, name, a short live state, and an arrow: announcements, events, gallery, Bukas Kaban, Patch. The next event's capacity cells sit on the events sign.

FORM: Campus Signboard (assigned), position 3 of my grounded list. seed:31fa704b212005ec

FINISH: unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance

## Unresolved decisions
- Whether the lead sign shows the next event's data (reuses the existing upcoming-events query) or stays static on first build.
- Placement of the existing small labels that sit above headings today (for example "Official Bulletin"): keep the words, move them to the sign's code plate, not above the heading.
- Hero imagery: one optimized image or none, rendered only when active.
