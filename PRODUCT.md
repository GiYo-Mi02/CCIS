# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

**Primary: CCIS students** of the University of Makati, about 1,700 of them, mostly on phones. They come to read what the council has announced, register for events and carry a QR ticket or attendance pass, check the calendar, and message the council when something is wrong. They can browse the public pages without an account; everything personal requires a verified `@umak.edu.ph` sign-in.

**Secondary: council officers and the DevCom team.** Officers hold scoped roles (content, registration, photobooth, read-only officer); the DevCom Head has full control. They publish announcements and events, verify students, scan tickets at the door, and answer messages from a staff dashboard. A new DevCom team inherits the platform each year, so it must stay legible to maintain.

## Product Purpose

The centralized website and student portal of the College of Computing and Information Sciences Student Council, University of Makati. It exists so that official council information and services live in one verified place instead of being scattered across social posts and separate forms. Success: a student finds the latest announcement, registers for an event and shows a working QR in under a minute on a phone; officers spend their time running events and answering students, not chasing sign-ups.

## Positioning

One official, connected home for CCIS students: announcements, event registration with QR tickets and attendance, a private line to the officers, and open transparency reports (Bukas Kaban), all tied to a verified UMak student account. A social page plus a form can post news or collect sign-ups, but not carry a student from announcement to ticket to attendance to answered question under one identity.

## Operating Context

- Students use it on phones, often between classes, on variable connections. Bandwidth is a real cost: the hosting plan is free-tier, so image weight and request count are product constraints, not polish.
- Events come in two kinds. Competitions need pre-registration to reserve a participant slot. General events and assemblies are open to all; attendees show a Universal Attendance QR generated from their account.
- Officers scan QR codes with a phone camera at the venue.
- Chat is private student-to-council conversation. Realtime connections are capped, so chat only connects when a student opens it.
- Sign-in is restricted to `@umak.edu.ph` accounts, with a private allowlist for named administrator exceptions.

## Capabilities and Constraints

- **Public:** home, About (UMak, the College, student organizations and officers by academic year, working committees), Bulletin Board announcements, Our Events and registration, public event calendar, Gallery, Patch (a student-made video series), Bukas Kaban (transparency reports as PDFs), FAQ, Privacy Policy.
- **Student account:** Google sign-in, consent and profile verification, event registration with QR ticket, personal attendance QR, email preferences, private chat with the council.
- **Staff dashboard:** announcements, event calendar, registrations and charts, ticket scanner, support inbox, FAQ, officers, verification, users and roles, and a site theme editor.
- **Constraints:** image budgets and lazy loading per `AGENTS.md` (the Officers page initial media must stay under 3 MB); no preloading of hidden slides or large PDFs; chat and Realtime lifecycle rules; accessibility behaviour intact; loading, empty, error and offline states preserved. The site must remain usable when more than 200 students are registered.
- **Terminology to keep:** Bulletin Board, Our Events, Bukas Kaban, Patch, Heron (the student body mascot; never "Tiger").

## Brand Commitments

Binding, confirmed by the project owner for the redesign:
- The Student Council seal, the CCIS and UMak logos, and the tagline "Code. Create. Connect."
- The green and gold identity: green `#123524` and gold `#FFBC00` (the values in `documentation/BRANDING.md`).
- All existing copy, word for word. Three corrections are permitted and nothing else: the typo "Announcemet", the footer email shown once instead of twice, and emoji glyphs replaced by matching `lucide-react` icons (emoji are forbidden by the brand guide).
- No emoji anywhere in the interface.

Not binding: typefaces, the cream page ground, layout, component shapes, motion.

## Evidence on Hand

Real content lives in the live database and storage: officers and committees by academic year, events, gallery items, Patch videos with thumbnails, a transparency report, and FAQs. Brand and campus assets are in `public/images` (seals, logos, UMak campus image, hero banners, developer photos). Copy and facts already on the site are inventoried in the README, `documentation/` and the components themselves.

Absent, and not to be fabricated: testimonials, member or event counts, statistics, awards, partner logos, and any claim not already on the site. Where a section has no real data (announcements are currently empty), the design shows an honest empty state, not invented content.

## Product Principles

1. **Lead with the student's next action.** The first screen of every page answers "what can I do here right now" before it explains anything.
2. **One official voice.** Everything that looks official is verifiably the council's; the interface never feels like a third-party template.
3. **Phone first, light by default.** Every layout is designed at phone width first, and every byte shown has to earn its place.
4. **Honest states.** Empty, loading, offline and error states are designed, not apologised for; nothing is faked to look busy.
5. **Hand-over friendly.** A new DevCom team should be able to read, theme and extend it without fighting it.

## Accessibility & Inclusion

Reduced-motion preferences are honoured (existing carousel already does). Keyboard operation and visible focus throughout, native dialogs or equivalent with focus return, labelled controls, sufficient contrast on the green and gold identity, and QR codes that stay scannable in low light. Interface language is English with Filipino terms of the community (for example Bukas Kaban).
