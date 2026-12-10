import assert from 'node:assert/strict';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { test } from 'node:test';

const app = readFileSync(new URL('../src/App.tsx', import.meta.url), 'utf8');
const calendar = readFileSync(
  new URL('../src/components/PublicEventCalendar.tsx', import.meta.url),
  'utf8',
);
const hero = readFileSync(new URL('../src/components/Hero.tsx', import.meta.url), 'utf8');
const homeMedia = readFileSync(new URL('../src/components/home/media.ts', import.meta.url), 'utf8');
const programsBand = readFileSync(new URL('../src/components/home/ProgramsBand.tsx', import.meta.url), 'utf8');
// The About page: InfoHub is the lazy entry, the page itself lives in src/components/about.
const aboutDir = new URL('../src/components/about/', import.meta.url);
const infoHub = [
  readFileSync(new URL('../src/components/InfoHub.tsx', import.meta.url), 'utf8'),
  ...readdirSync(aboutDir).sort().map(file => readFileSync(new URL(file, aboutDir), 'utf8')),
].join('\n');
const developerDedication = readFileSync(
  new URL('../src/components/DeveloperDedication.tsx', import.meta.url),
  'utf8',
);
const faq = readFileSync(new URL('../src/components/FaqSection.tsx', import.meta.url), 'utf8');

test('public calendar uses solid semantic category blocks', () => {
  assert.match(app, /General Event Activity/);
  assert.match(app, /bg-\[#123524\] p-4 rounded-2xl/);
  assert.match(app, /Priority Academic \/ Deadline Event/);
  assert.match(app, /bg-\[#FFBC00\] p-4 rounded-2xl/);
  assert.match(calendar, /bg-\[#FFBC00\] text-\[#123524\] border-\[#FFBC00\]/);
  assert.match(calendar, /bg-\[#123524\] text-white border-\[#123524\]/);
});

test('landing hero fills the usable viewport height and centres its content', () => {
  assert.match(hero, /calc\(100svh - 4rem\)/);
  assert.match(hero, /flex w-full items-center/);
  assert.match(hero, /fontSize: 'clamp\(3rem, 6\.4vw, 5\.75rem\)'/);
  assert.doesNotMatch(hero, /min-h-\[90vh\]/);
});

test('landing hero keeps its words, actions and image budget', () => {
  assert.match(hero, /Code\. Create\.<br \/>/);
  assert.match(hero, /Connect\./);
  assert.match(hero, /The central platform for all College of Computing and Information Sciences student initiatives, announcements, events, and dynamic representative helpdesks\./);
  assert.match(hero, /Explore bulletins/);
  assert.match(hero, /About the Council/);
  assert.match(hero, /id="hero-cta-announcements"/);
  assert.match(hero, /id="hero-cta-learn-more"/);
  // Egress rules: no full-size banners in the hero, only small hashed WebP photographs.
  assert.doesNotMatch(hero, /hero-section\d?\.(png|jpg)|hero-\d\.webp/);
  // Four event moments: two per side on wide screens, all four in the compact grid.
  assert.equal((hero.match(/<MomentFrame/g) ?? []).length, 5, 'four frames in the xl layout and one mapped frame in the grid');
  assert.match(hero, /moments\.map\(\(moment, index\) =>/);
  assert.match(hero, /<MomentModal/);
  assert.doesNotMatch(homeMedia, /heroOfficers/);
  for (const file of readdirSync(new URL('../public/images/home/', import.meta.url))) {
    assert.match(file, /^[a-z-]+(-\d)?(-sm)?\.[0-9a-f]{8}\.webp$/, `${file} is a hashed WebP`);
    const bytes = statSync(new URL(`../public/images/home/${file}`, import.meta.url)).size;
    assert.ok(bytes <= 120 * 1024, `${file} stays under 120 KB`);
  }
});

test('landing hero facts are the college real figures only', () => {
  assert.match(hero, /value: '5', label: 'Program offerings/);
  assert.match(hero, /value: 'Est\. 1972', label: 'Public University of the City of Makati'/);
  assert.match(infoHub, /Established 1972/);
  for (const program of [
    'B.S. in Information Technology',
    'B.S. in Computer Science',
    'Diploma in Application Development',
    'Diploma in Computer Network Administration',
  ]) {
    assert.ok(infoHub.includes(program), `${program} is listed on the About page`);
  }
  assert.equal((programsBand.match(/\{ name: '/g) ?? []).length, 5);
});

test('home page shows the portal directory with only existing labels', () => {
  const directory = readFileSync(new URL('../src/components/Directory.tsx', import.meta.url), 'utf8');
  for (const label of ['Announcements', 'Our Events', 'Gallery', 'Patch']) {
    assert.match(directory, new RegExp(`label: '${label}'`));
  }
  assert.match(directory, /aria-label="Site sections"/);
  assert.match(app, /<Directory onNavigate=\{handleNavigate\} \/>/);
  assert.match(app, /<ProgramsBand onOpenCollege=/);
  assert.match(app, /<HelpdeskBand onMessage=/);
});

test('Info Hub exposes a branded More Orgs menu with official logos', () => {
  assert.match(infoHub, />More Orgs</);
  assert.match(infoHub, /aria-haspopup="menu"/);
  assert.match(infoHub, /role="menu"/);
  // The official logos, as the small hashed WebP copies the home page already serves.
  assert.match(infoHub, /const \[ORG_CCIS, ORG_CS, ORG_SIC\] = HOME_MEDIA\.orgs/);
  assert.match(infoHub, /logo: ORG_CCIS\.src/);
  assert.match(infoHub, /logo: ORG_CS\.src/);
  assert.match(infoHub, /logo: ORG_SIC\.src/);
  assert.match(infoHub, /UMak Society of Innovative Computing/);
  assert.match(infoHub, /primary: '#10B982'/);
  assert.match(infoHub, /accent: '#00FFFF'/);
  assert.match(infoHub, /title: 'Social Responsibility'/);
  assert.match(infoHub, /Choose an official CCIS organization/);
});

test('Info Hub does not block static About tabs on organization data', () => {
  assert.match(infoHub, /const \[loading, setLoading\] = useState\(false\)/);
  assert.match(infoHub, /if \(activeInfoTab === 'org' && loading\)/);
  // Explicit columns only (no select('*')).
  assert.doesNotMatch(infoHub, /select\('\*/);
});

test('About page uses the Campus Playground system and small images only', () => {
  // Tokens, not the old hard-coded colours; no glass cards; no label-and-bar headings.
  assert.doesNotMatch(infoHub, /#1A3C2E|#F5B400|backdrop-blur/);
  assert.doesNotMatch(infoHub, /h-1 w-(16|20) .*rounded-full/);
  // The UMak sub-tab keeps the university's navy through one scoped theme.
  assert.match(infoHub, /data-theme=\{activeInfoTab === 'umak' \? 'umak' : undefined\}/);
  const css = readFileSync(new URL('../src/index.css', import.meta.url), 'utf8');
  assert.match(css, /\[data-theme="umak"\] \{[^}]*--color-forest: var\(--color-primary-green\)/);
  // No multi-hundred-kilobyte originals: logos and the campus photograph are small hashed WebP files.
  assert.doesNotMatch(infoHub, /ccis_logo\.jpg|Computer-Society\.png|SIC_logo\.jpg|UMak_Logo\.png|umak_bg\.jpg/);
  for (const file of readdirSync(new URL('../public/images/about/', import.meta.url))) {
    assert.match(file, /^[a-z-]+\.[0-9a-f]{8}\.webp$/, `${file} is a hashed WebP`);
    const bytes = statSync(new URL(`../public/images/about/${file}`, import.meta.url)).size;
    assert.ok(bytes <= 200 * 1024, `${file} stays under 200 KB`);
  }
});

test('About page carries one dealt moment, loaded from the kit files only on that page', () => {
  assert.equal((infoHub.match(/data-moment="/g) ?? []).length, 1);
  assert.match(infoHub, /data-moment="photo-chapters"/);
  assert.match(infoHub, /const MOMENTS_URL: string = '\/assets\/moments\/moments\.js'/);
  for (const file of ['moments.js', 'lib.js', 'photo-chapters/moment.js', 'photo-chapters/moment.css']) {
    statSync(new URL(`../public/assets/moments/${file}`, import.meta.url));
  }
});

test('developer cards keep a non-scrolling dialog with compact sections and a wide layout', () => {
  const css = readFileSync(new URL('../src/index.css', import.meta.url), 'utf8');
  assert.match(developerDedication, /\[LEAD_DEVELOPER, QA_DEVELOPER, CHARLES_TOGLE\]/);
  assert.match(developerDedication, /https:\/\/6digits\.dev/);
  assert.match(developerDedication, /https:\/\/github\.com\/CharlesTogle/);
  assert.match(developerDedication, /Click to view details/);
  assert.match(developerDedication, /createPortal/);
  assert.match(developerDedication, /DEVELOPER_PANELS = \['About', 'Contributions', 'Links'\]/);
  assert.match(developerDedication, /<dialog[\s\S]*?overflow-hidden[\s\S]*?selectedDev\.photoUrl[\s\S]*?selectedDev\.bio[\s\S]*?Key contributions/);
  assert.doesNotMatch(developerDedication.slice(developerDedication.indexOf('<dialog')), /overflow-[xy]-auto/);
  assert.match(css, /\.developer-dialog-card\s*\{\s*display: grid;\s*grid-template-columns:/);
});

test('organization navigation wraps without category labels or left accent borders', () => {
  assert.match(infoHub, /flex max-w-full flex-wrap items-center/);
  assert.doesNotMatch(infoHub, /overflow-x-auto/);
  assert.doesNotMatch(infoHub, /borderLeftColor|borderLeftWidth/);
  assert.doesNotMatch(infoHub, /Mother Organization|Local Academic Organization/);
});

test('FAQ cards are rounded bordered cards with compact, accessible controls', () => {
  // Each question is a white rounded card with a full hairline border that turns gold when open.
  assert.match(faq, /overflow-hidden rounded-xl border bg-white shadow-sm/);
  assert.match(faq, /'border-\[#FFBC00\]\/40'/);
  assert.match(faq, /'border-\[#123524\]\/10'/);
  assert.doesNotMatch(faq, /border-r-zinc|border-l-4/);
  // The question row stays compact on phones and is a real disclosure button.
  assert.match(faq, /min-h-17 w-full items-center justify-between gap-4 px-5 py-4/);
  assert.match(faq, /aria-expanded=\{isOpen\}/);
  assert.match(faq, /aria-controls=\{answerId\}/);
});

test('splash paints from the HTML before the bundle and plays its intro on the first visit only', () => {
  const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  const boot = readFileSync(new URL('../public/boot.js', import.meta.url), 'utf8');
  const loader = readFileSync(new URL('../src/components/LoadingScreen.tsx', import.meta.url), 'utf8');
  const rootRouter = readFileSync(new URL('../src/RootRouter.tsx', import.meta.url), 'utf8');
  const css = readFileSync(new URL('../src/index.css', import.meta.url), 'utf8');
  // The splash is in the document itself, ahead of #root, on the page's cream ground.
  assert.ok(html.indexOf('id="boot-splash"') < html.indexOf('id="root"'));
  assert.match(html, /#boot-splash \{[^}]*background: #FAF7EA/);
  assert.match(html, /<script src="\/boot\.js"><\/script>/);
  assert.doesNotMatch(html, /<script>(?!<\/script>)/, 'no inline script: the CSP allows only same-origin files');
  // First visit decides the full intro; the admin console never gets it.
  assert.match(boot, /localStorage\.getItem\('ccis_intro_seen'\)/);
  assert.match(boot, /indexOf\('\/admin'\) === 0/);
  assert.match(boot, /setTimeout\(release, 6000\)/, 'a safety net releases the page if the app never starts');
  assert.match(loader, /INTRO_SEEN_KEY = 'ccis_intro_seen'/);
  assert.match(loader, /document\.fonts/);
  assert.doesNotMatch(loader, /gsap/);
  // One controller, mounted eagerly by the router, not lazily by the public app.
  assert.equal((rootRouter.match(/<LoadingScreen \/>/g) ?? []).length, 2);
  assert.doesNotMatch(app, /LoadingScreen/);
  // The home entrance waits under the splash and the page cannot shift when the lock releases.
  assert.match(css, /html\[data-booting\] \.animate-rise/);
  assert.match(css, /scrollbar-gutter: stable/);
});

test('home closes with the engineering team, then the FAQ, then the helpdesk', () => {
  const developers = app.indexOf('<DeveloperDedication />');
  const faqSection = app.indexOf('<FaqSection />');
  const helpdesk = app.indexOf('<HelpdeskBand');
  assert.ok(developers > 0 && developers < faqSection && faqSection < helpdesk);
  const community = readFileSync(new URL('../src/components/home/CommunityCards.tsx', import.meta.url), 'utf8');
  assert.match(community, /The people behind CCIS Student Council/);
});

test('pill buttons skid their arrow through the disc, then swap colours', () => {
  const decor = readFileSync(new URL('../src/components/home/Decor.tsx', import.meta.url), 'utf8');
  assert.match(decor, /export function SkidArrow/);
  assert.match(decor, /group-hover:translate-x-\[180%\]/, 'the first arrow leaves to the right');
  assert.match(decor, /translate-x-\[-180%\][^"]*group-hover:translate-x-0/, 'the second arrow enters from the left');
  assert.match(decor, /hover:bg-sun hover:text-forest-deep/, 'the forest pill turns gold on hover');
  assert.match(decor, /motion-reduce:hidden/, 'reduced motion keeps one still arrow');
});

test('home sections slide in once from the left or right and stay revealed', () => {
  const reveal = readFileSync(new URL('../src/components/home/Reveal.tsx', import.meta.url), 'utf8');
  const css = readFileSync(new URL('../src/index.css', import.meta.url), 'utf8');
  assert.match(reveal, /const revealedIds = new Set<string>\(\)/);
  assert.match(reveal, /sharedObserver\?\.unobserve\(entry\.target\)/, 'a block is never hidden again');
  assert.ok((app.match(/<Reveal id="home-/g) ?? []).length >= 9);
  assert.match(app, /<Reveal id="home-directory" from="left">/);
  assert.match(app, /<Reveal id="home-events" from="right">/);
  assert.match(css, /\.reveal\[data-reveal="left"\]:not\(\[data-shown\]\)/);
  assert.match(css, /\.reveal:not\(\[data-shown\]\) \{ transform: none !important; \}/, 'reduced motion: no slide');
});

test('Events filter updates only the cards, from a cache, without the full-page skeleton', () => {
  const registration = readFileSync(new URL('../src/components/Registration.tsx', import.meta.url), 'utf8');
  assert.match(registration, /const eventsCache = new Map/);
  assert.match(registration, /const key = eventsCacheKey\(filter, currentPage\);/);
  assert.doesNotMatch(registration, /setLoading\(true\)/, 'filter and page changes never return to the page skeleton');
  assert.match(registration, /aria-busy=\{eventsLoading\}/);
  assert.match(registration, /<RegistrationCardsSkeleton \/>/);
  // Registrations are fetched per account, not per filter click.
  assert.match(registration, /\}, \[userId\]\);/);
});

test('a loading page shows the skeleton of that page, not a second navigation bar', () => {
  const skeleton = readFileSync(new URL('../src/components/common/Skeleton.tsx', import.meta.url), 'utf8');
  assert.match(app, /<Suspense fallback=\{<PageSkeleton page=\{activeTab\} \/>\}>/);
  assert.doesNotMatch(app, /FullPageSkeleton/);
  for (const page of ['info', 'announcements', 'registration', 'gallery', 'patch', 'account', 'messages']) {
    assert.match(skeleton, new RegExp(`case '${page}':`));
  }
  assert.doesNotMatch(skeleton, /bg-stone-850/, 'only real colours, so a skeleton is never invisible');
});

test('page changes slide like a slideshow and can be switched off in one place', () => {
  const transition = readFileSync(new URL('../src/components/PageTransition.tsx', import.meta.url), 'utf8');
  assert.match(transition, /export const PAGE_TRANSITIONS_ENABLED = true;/);
  assert.match(transition, /'animate-fade-in'/, 'switched off, pages keep the old fade');
  assert.match(app, /<PageTransition page=\{activeTab\}>/);
});

test('hero moments: whole photographs, a pop-up with the story, and admin-edited content', () => {
  const frames = readFileSync(new URL('../src/components/home/HeroMoments.tsx', import.meta.url), 'utf8');
  const store = readFileSync(new URL('../src/components/home/heroMomentsStore.ts', import.meta.url), 'utf8');
  const migration = readFileSync(
    new URL('../supabase/migrations/20261205180534_home_hero_moments.sql', import.meta.url),
    'utf8',
  );

  // Never cropped or zoomed: the frame and the pop-up both contain the whole picture.
  assert.match(frames, /aspect-video w-full object-contain/);
  assert.match(frames, /max-h-\[52svh\] w-full object-contain/);
  assert.doesNotMatch(frames, /object-cover/);
  // Hover: the snapshot lifts, the plate slides out, the photo zooms a touch, a chip rises.
  assert.match(frames, /group-hover:-translate-y-1\.5/);
  assert.match(frames, /group-hover:scale-\[1\.03\]/);
  assert.match(frames, /See the moment/);
  assert.match(frames, /motion-reduce:transition-none/);
  // The pop-up is a real dialog: labelled, Escape closes it, focus is trapped and returned.
  assert.match(frames, /role="dialog"/);
  assert.match(frames, /aria-modal="true"/);
  assert.match(frames, /event\.key === 'Escape'/);
  assert.match(frames, /returnFocusTo\?\.focus\(\)/);

  // One small request per visit, explicit columns, built-in photos when the table cannot answer.
  assert.match(store, /\.from\('home_hero_moments'\)/);
  assert.doesNotMatch(store, /select\('\*'\)/);
  assert.match(store, /if \(inFlight\) return inFlight;/);
  assert.match(store, /return currentHeroMoments\(\);/);

  // The built-in photos are the migration's seed photos, and every file exists and is small.
  for (const path of store.match(/\/images\/(?:moments|home)\/moment-[^']+\.webp/g) ?? []) {
    assert.ok(migration.includes(path), `${path} is seeded by the migration`);
    const bytes = statSync(new URL(`../public${path}`, import.meta.url)).size;
    assert.ok(bytes <= 200 * 1024, `${path} stays under 200 KB`);
  }
  assert.equal((store.match(/image_url: '\/images\/moments\//g) ?? []).length, 4);
  for (const file of readdirSync(new URL('../public/images/moments/', import.meta.url))) {
    assert.match(file, /^moment-\d\.[0-9a-f]{8}\.webp$/, `${file} is a hashed WebP`);
  }

  // Admin: a dedicated section for content staff, saving by slot and updating the public cache.
  const manager = readFileSync(new URL('../src/admin/sections/HeroMomentsManager.tsx', import.meta.url), 'utf8');
  const adminApp = readFileSync(new URL('../src/admin/AdminApp.tsx', import.meta.url), 'utf8');
  assert.match(adminApp, /case 'hero': return <HeroMomentsManager \/>;/);
  assert.match(manager, /\.eq\('slot', moment\.slot\)/);
  assert.match(manager, /folder: 'home-moments'/);
  assert.match(manager, /entityType: 'home_hero_moments'/);
  assert.match(manager, /setHeroMoments\(next\)/);
  assert.doesNotMatch(manager, /\.insert\(|\.delete\(\)/, 'the four slots are fixed');
});

test('gallery grid photos open their detail pop-up', () => {
  const gallery = readFileSync(new URL('../src/pages/GalleryPage.tsx', import.meta.url), 'utf8');
  assert.match(gallery, /onClick=\{\(\) => setDetailItem\(item\)\}/);
  // The photo box sits above the card's button, so it must let clicks through to it.
  assert.match(gallery, /<div className="pointer-events-none overflow-hidden relative bg-stone-100 w-full h-full">/);
});

test('signed-out visitors request announcements without the author profile', () => {
  const announcements = readFileSync(new URL('../src/components/Announcements.tsx', import.meta.url), 'utf8');
  assert.match(announcements, /\.select\(signedIn \? '\*, profiles\(full_name\)' : '\*'\)/);
  assert.match(announcements, /if \(sessionPending\) return;/);
});

test('the Bulletin Board filters both notice groups and keeps its shared reader', () => {
  const announcements = readFileSync(new URL('../src/components/Announcements.tsx', import.meta.url), 'utf8');
  const dialog = readFileSync(new URL('../src/components/common/PublicDialog.tsx', import.meta.url), 'utf8');
  assert.match(announcements, /const pinned = filtered\.filter\(ann => ann\.pinned\)/);
  assert.match(announcements, /const latest = filtered\.filter\(ann => !ann\.pinned\)/);
  assert.match(announcements, /aria-pressed=\{activeCategory === cat\.id\}/);
  assert.match(announcements, /if \(previewMode\) \{\s*query = query\.eq\('pinned', true\)\.limit\(3\)/);
  assert.match(announcements, /<PublicDialog titleId="announcement-reader-title"/);
  assert.match(dialog, /dialog\.showModal\(\)/);
  assert.match(dialog, /onCancel=/);
  assert.match(dialog, /opener\.focus\(\{ preventScroll: true \}\)/);
});

test('event priority is separate from entry type and registration returns can load one event', () => {
  const registration = readFileSync(new URL('../src/components/Registration.tsx', import.meta.url), 'utf8');
  assert.match(registration, /query = query\.eq\('category', filter\)/);
  assert.match(registration, /const competition = event\.event_type === 'competition'/);
  assert.match(registration, /if \(loading \|\| !preselectedEventId \|\| listedEvent \|\| matchingResult\) return;/);
  assert.match(registration, /\.from\('events_with_slots'\)\s*\.select\('\*'\)\s*\.eq\('id', id\)/);
  // The badge follows the kind of event; joining follows "registration needed".
  assert.match(registration, /selectedEvent\?\.registration_required && !alreadyRegistered && !isFull/);
  assert.match(registration, /\{event\.registration_required \? \(/);
});

test('My Account opens the combined Profile by default and the registration action opens My Tickets', () => {
  const account = readFileSync(new URL('../src/pages/AccountPage.tsx', import.meta.url), 'utf8');
  const registration = readFileSync(new URL('../src/components/Registration.tsx', import.meta.url), 'utf8');
  assert.match(account, /initialSection = 'profile'/);
  assert.match(account, /visited\.has\('profile'\)[\s\S]*?<AttendancePass[\s\S]*?<AccountProfile/);
  assert.match(account, /visited\.has\('registrations'\) &&/);
  assert.match(app, /onViewParticipantTickets=\{\(\) => \{\s*handleNavigate\('account'\);\s*setAccountSection\('registrations'\)/);
  assert.match(registration, /onGetQr=\{\(\) => openEvent\(event\.id, 'attendance'\)\}/);
  assert.match(registration, /openAttendanceProfile[\s\S]*?onNavigate\?\.\('account'\)/);
});

test('account passes use the server-issued credential and retrieve only the signed-in student’s tickets', () => {
  const account = readFileSync(new URL('../src/pages/AccountPage.tsx', import.meta.url), 'utf8');
  const passes = readFileSync(new URL('../src/components/account/AccountPasses.tsx', import.meta.url), 'utf8');
  assert.match(account, /profile\.id !== user\.id/);
  assert.match(passes, /if \(!approved \|\| passToken\) return/);
  assert.match(passes, /issueAttendancePass\(false\)/);
  assert.match(passes, /<QRBlock value=\{passToken\}/);
  assert.doesNotMatch(passes, /CCIS-AUDIENCE:/);
  assert.match(passes, /<QRBlock value=\{registrationPass\(ticket\.id\)\}/);
  assert.match(passes, /\.eq\('profile_id', profileId\)\s*\.order\('registered_at', \{ ascending: false \}\)\s*\.limit\(20\)/);
});
