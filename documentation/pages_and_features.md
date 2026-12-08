# 🎨 Page-by-Page & Feature Directory

This chapter details every page, sub-feature, component, and user flow implemented on the CCIS Student Council Platform.

---

## 🌐 1. Public-Facing Student Portal (`src/App.tsx`)

The main entry point for students. Pages are swapped dynamically using an active tab state (`activeTab`) inside a single-page React wrapper.

### A. Hero & Landing Welcome Panel (`src/components/Hero.tsx`)
* **Features**:
  * **Curtain Entry Transition**: Operates a slide-up animation overlay on first visit using a GSAP timeline inside `LoadingScreen.tsx` to delay content rendering until core assets have initialized.
  * **Welcome CTA Callouts**: Dynamic navigation triggers ("Learn More", "Announcements") that route students to specific sections using smooth scroll hooks.
* **Implementation**: Uses direct state transitions passed via props from `App.tsx`.

### B. Dynamic Calendar & Upcoming Sidebar (`src/components/PublicEventCalendar.tsx`)
* **Features**:
  * **Calculated Calendar Grid**: Grid generator dynamically maps months and plots days.
  * **Color Cues**: General student activities (sports, tutorials) display dark green markings; priority deadlines (midterms, orgfee signups) show yellow/gold markings.
  * **Timeline Sidebar**: Queries the database to list the 5 most immediate upcoming events with dates and times.
* **Implementation**: Interacts with the `events` table. Utilizes Javascript date functions to structure the monthly offset tables.

### C. Bulletin Board (`src/components/Announcements.tsx`)

- Search published posts by title or content and filter by category. Matching pinned posts appear first, followed by the latest unpinned updates. The Home preview shows up to three pinned notices.
- The shared reader shows the full notice, publication date, author, and any poster. Escape closes the reader and returns focus to the card. Signed-out visitors see the council administrator label.

### D. Our Events (`src/components/Registration.tsx`)

- Upcoming events are paged and cached by schedule category. Each ticket card distinguishes that category from the entry type. Participants register for competitions. General attendees use the Universal Attendance QR in their account.
- Event cards show the date, time, and venue together. View details opens the full description. The general-entry prompt leads to Profile, and staff record attendance when they scan the QR at the event.
- Registration still checks capacity through `register_for_event`. The confirmation opens the student's account to view the ticket. Calendar links and sign-in returns can retrieve the selected upcoming event when it falls outside the current page.
- In a desktop browser preview with the same test content, image payloads changed from 58 kB to 43 kB on the Bulletin Board and from 49 kB to 126 kB on Our Events. The Events header reuses the 83 kB AI-TECH photo served with the frontend.
- To roll back the redesign, revert its frontend and test changes together. The release uses the existing database functions and stored media paths.

### My Account (`src/pages/AccountPage.tsx`)

- My Account opens Profile, where students can find their Attendance Pass and account details. The page uses the server-issued QR for approved profiles and links pending or declined profiles to verification support. Replacing the QR invalidates saved and printed copies.
- My Tickets loads the student's latest participant registrations on first visit. The confirmation action in Our Events opens My Tickets. Profile contains account details, email preferences, verification support, and sign-out.
- Save PNG exports the selected credential. Print uses the same credential card without the surrounding account controls. To roll back the redesign, revert the Account UI, its event handoff, print styles, and related tests together.

### Students Showcase

- The composer has three steps. Choose optional photos, edit them with a draggable crop grid, then fill in the project details, tags, links, and team members. New photos support square (1080 × 1080), portrait (1080 × 1350), and landscape (1600 × 900). The server checks the frame, writes the optimized WebP and thumbnail, and uses the existing review queue.
- The desktop browse sidebar stays beside the feed while scrolling. Existing posts keep their stored images. Test with the existing Showcase development flags and revert the frontend and photo-endpoint changes together if needed.
- In one local campus-photo test, the original portrait output was 80 kB with a 20 kB thumbnail. The square crop was 92 kB with a 29 kB thumbnail, and the landscape crop was 189 kB with a 28 kB thumbnail. Sizes vary by photo and crop.

### Admin queue counts, site activity, and Audit Logs

- The admin sidebar shows unread concern conversations, pending Showcase reviews when enabled, and complete profiles awaiting verification. Counts follow the existing queue roles and refresh without opening another Realtime connection.
- Active users is an estimate from visible browsers seen in the last two minutes. It counts signed-in accounts once across devices and guests once per activity cookie. The 30-minute first-party cookie is HttpOnly and contains a random browser ID. Activity rows contain a browser ID, an optional verified account ID, and the last heartbeat. A ten-minute job removes activity and issuance rate-limit rows older than fifteen minutes. Raw IP addresses are excluded from the activity records.
- In `npm run dev` and `npm run dev:showcase`, the active-user total reflects visitors on that Vite server and resets when it restarts. Admin access uses the Supabase project configured for that preview. A deployed build uses the database-backed count.
- Audit Logs is read-only and restricted to the DevCom Head. It records admin changes to Showcase, verifications, concerns, and accounts from the date the migration is applied. The chain verifier checks the audited payloads, record order, links, and stored chain head inside the database. An independent copy of the chain head would be needed to verify a whole-chain rewrite by a privileged database operator.
- Apply the forward migration after approval, then deploy the updated `delete-user` Edge Function and frontend. Configure a dedicated `CCIS_ACTIVITY_COOKIE_SECRET` of at least 32 characters and the existing server-only `SUPABASE_SECRET_KEY` in Vercel. Keep the same cookie secret across instances for the same environment. Showcase uses its existing build and server flags. Verify the scheduled `ccis-site-activity-prune` job and check the dashboard counters and audit viewer with authorized test identities.
- To roll back, restore the prior frontend and `delete-user` builds together. Existing audit entries can stay in place. If activity must be disabled at the database level, unschedule only `ccis-site-activity-prune` in an approved follow-up. Preserve audit records and the chain head during any rollback.

### E. InfoHub Directory (`src/components/InfoHub.tsx`)
* **Features**:
  * **Historical Terms Selector**: Dropdown selector lets users switch between academic terms (**AY 2026-2027**, **AY 2025-2026**, **AY 2024-2025**).
  * **Executive Board Directory**: Renders officers sorted by hierarchy (Chairperson $\rightarrow$ Vice Chairperson $\rightarrow$ Secretary $\rightarrow$ Treasurer $\rightarrow$ Auditor).
  * **Year Representatives Directory**: Groups and lists representatives sequentially by year level (1st $\rightarrow$ 4th Year).
  * **Working Committees Desk**: Displays details, responsibilities, icons, and sub-divisions for each active working committee.
  * **Searchable FAQ Accordion**: Collapsible questions list with a search text input.
* **Implementation**: Standardizes input strings (e.g. converting double spacing) to ensure clean grouping rules in client-side code.

### F. Photobooth Frame Studio (`src/pages/GalleryPage.tsx`)
* **Features**:
  * **Live webcam Composite**: Connects to the user's camera stream and allows taking pictures.
  * **Polaroid & Retro Borders**: Users select graphic layouts to superimpose onto the photo.
  * **Public Gallery**: Displays a grid of user-uploaded snapshots.
* **Implementation**: Uses HTML5 Canvas elements to merge the webcam frame and layout borders into a single downloadable JPEG.

### G. Bukas Kaban Transparency Ledger (`src/pages/BukasKabanPage.tsx`)
* **Features**:
  * **Financial Charts**: Visualizes collection funds vs outgoing expenses using interactive graphs.
  * **Official PDF Repository**: Lists official financial sheets and liquidation documents available for direct download.
* **Implementation**: Fetches records from `public.transparency_reports` and uses local canvas elements to render charts.

### H. Patch Studio Video Player (`src/pages/PatchPage.tsx`)
* **Features**:
  * **Autoplay Hover Previews**: Hovering over video cards triggers video preview loops.
  * **Cinematic Lightbox**: Clicking a video opens a fullscreen player.
  * **Categories tabs**: Filters videos by "Full Episodes", "Highlights", and "Behind the Scenes".
* **Implementation**: Leverages HTML5 `<video>` refs for hover detection. Feeds from video assets in Supabase Storage.

### I. Support Widget (`src/components/SupportWidget.tsx`)
* **Features**:
  * **Floating Help Launcher**: Present in the bottom corner of all pages.
  * **Direct Chat Panel**: Provides a chat box interface that routes message streams directly to the admin dashboard.
  * **Live Typing Indicators**: Synchronizes read receipts in real-time.
* **Implementation**: Subscribes to real-time updates from `public.messages` and `public.conversations`.

---

## 🛠️ 2. Admin & Developer Dashboard (`src/admin/AdminApp.tsx`)

A secure control panel restricted to authorized roles.

### A. Dashboard Overview (`sections/Dashboard.tsx`)
* Renders telemetry dashboards showing registration trends, active student accounts, and quick access buttons.

### B. Announcements Manager (`sections/AnnouncementsManager.tsx`)
* Admin panel to write, edit, delete, publish, or pin announcements. Pinned announcements stay at the top of the student feed.

### C. Event Scheduler (`sections/EventCalendar.tsx`)
* Renders a calendar view where admins can click dates to create events, set capacity caps, specify categories, and configure location tags.

### D. Registration & CSV Manager (`sections/RegistrationManager.tsx`)
* Lists registrations for active events. Admins can manually update status flags (e.g., mark as "Attended" or "Cancelled") and download the list as a CSV file.

### E. Live Ticket Scanner (`sections/TicketScanner.tsx`)
* Uses the admin's device camera to scan ticket QR codes. Decodes the ticket ID, queries the database, checks capacity, marks the ticket as attended, and plays audio alerts (success/error chimes).

### F. Support Desk Inbox (`sections/MessagesInbox.tsx`)
* Consolidated console for student inquiries. Lists active chat threads with status tags (`New`, `In Progress`, `Resolved`). Admins can exchange messages and send canned replies.

### G. Officers & Committee Manager (`sections/OfficersManager.tsx`)
* Manage officers, set their display order, assign them to committees, and filter them by term (AY).

### H. User & Role Editor (`sections/UserManager.tsx`)
* Lists user profiles. Admins can ban users, lift bans, modify roles (e.g., promote to "Content Officer"), and edit student registration profiles.

### I. Verification Desk (`sections/VerificationManager.tsx`)
* Lists pending student registrations that require review. Admins verify student credentials and approve accounts.

### J. FAQ Manager (`sections/FaqManager.tsx`)
* Panel to add, edit, and organize FAQs.

### K. Theme Settings (`sections/SettingsRoles.tsx`)
* Admins can customize the platform's color palette (Primary, Accent, Background) using a color picker. Updates apply to all users in real-time via Supabase realtime connections.
