# MASTER PLAN: CampusPulse — Centralized Campus Information Discovery Platform

> **Target Execution Agent:** Codex / Antigravity / AI Coding Assistant
>
> **Runtime & SDK:** Expo SDK 57 (`expo@^57.0.9`, React Native `0.86.2`, React `19.2.3`, Expo Router v57)
>
> **Platforms:** Universal Single Codebase — iOS, Android (via Expo Go), and Web (`localhost:8081`)
>
> **Backend:** Supabase Free Tier Only (PostgreSQL, Auth, Realtime, Storage)
>
> **Hard Constraints:** **NO Docker**, **NO paid APIs/services**, **NO external server hosting** (runs locally via `npx expo start` + hosted Supabase Free Tier), **NO AI-slop UI**.

---

## 1. Core Product Mission & Architectural Truths

Build a **Centralized Campus Information Discovery Platform** that replaces fragmented WhatsApp groups, verbal notices, notice boards, and scattered portals with a **single authoritative publishing and discovery layer**.

### Non-Negotiable Product Boundaries

1. **Publish-Only Source of Truth:** Authorized and verified faculty, administrative staff, and system admins publish once and update in place. Students discover filtered, verified updates. The app **never** scrapes WhatsApp, personal emails, or private messages.
2. **Immutable Audit & Version History:** When a publisher edits an announcement (e.g., changing Room `B-204` to `C-301`), the database automatically archives the previous state, logs the field-level diff, increments `version_number`, and flips the status badge to `UPDATED`.
3. **Authority-Aware Conflict Detection:** If two official announcements target the same course, semester, category, and date with conflicting details, the platform surfaces an inline **Conflicting Official Information** banner ordered by institutional hierarchy:
   `System Admin / Exam Office (Level 4) > Admin Office (Level 3) > Department Coordinator (Level 2) > Faculty (Level 1)`.
4. **Production Registration and Role Approval**
   - **Students** register with email, password, department, course, and semester. They can use the personalized feed, Deadline Calendar, saved deadlines, and student queries.
   - **Staff applicants** register as students and request Faculty, Department Coordinator, or Office Staff access from Profile.
   - **Administrators** approve or reject pending requests in the Admin Console. Approval grants the requested role and verified status together. The console also supports account management, notice moderation, and platform analytics.

---

## 2. Design Direction — Swiss Editorial & Tactile Paper ("No AI Slop")

### Anti-Slop Rules (STRICTLY ENFORCED)

* **DO NOT** use dark-mode neon purple/cyan/pink gradients, glowing borders, glassmorphism blobs, or generic SaaS dashboard templates.
* **DO NOT** use emojis as primary navigation icons (use crisp `lucide-react-native` icons with `1.75px` stroke width).
* **DO NOT** add fake AI chatbots, fake sparkline charts, or placeholder lorem ipsum text.

### Visual System & Tokens (`src/theme/tokens.ts`)

* **Aesthetic:** Tactile Academic Paper meets Swiss Editorial Grid. Light-first, calm, authoritative, ultra-scannable.
* **Color Palette:**
  * `bgCanvas`: `#F7F6F2` (Warm Alabaster Paper — primary app/web background)
  * `bgSurface`: `#FFFFFF` (Crisp Card Surface)
  * `bgSubtle`: `#EFECE6` (Filter chips, table headers, diff well)
  * `borderHairline`: `#E2DFD7` (`1px` architectural borders)
  * `inkPrimary`: `#141518` (High-contrast carbon ink)
  * `inkSecondary`: `#525660` (Metadata & descriptions)
  * `inkMuted`: `#858A96` (Timestamps & placeholders)
  * `brandPrimary`: `#1E3A8A` (Authoritative Oxford Cobalt)
  * `brandAccent`: `#2563EB` (Interactive links & active rings)
  * **Semantic Status Badges (Always paired with uppercase text + icon, never color alone):**
    * `CURRENT`: Background `#ECFDF5`, Border `#A7F3D0`, Text `#065F46`
    * `UPDATED`: Background `#FFFBEB`, Border `#FDE68A`, Text `#92400E`
    * `EXPIRED`: Background `#FEF2F2`, Border `#FECACA`, Text `#991B1B`
    * `ARCHIVED`: Background `#F3F4F6`, Border `#D1D5DB`, Text `#374151`
* **Typography:**
  * Headings & Body: `PlusJakartaSans` (loaded via `expo-font` / `@expo-google-fonts/plus-jakarta-sans`)
  * Metadata, Room Codes, Timestamps, Version Tags (`v1 → v2`): `JetBrainsMono` (`@expo-google-fonts/jetbrains-mono`)
* **Responsive Layout Rules:**
  * **Mobile (`width < 900px`):** Single-column feed with sticky search/filter header and floating pill bottom tab bar (`Feed`, `Calendar`, `Queries`, `Admin` for admins, `Profile`, plus `+ Publish` FAB for verified Faculty/Staff/Admins).
  * **Web and tablet navigation:** A `240px` sidebar appears at `900px`. On web at `1024px` and above, selecting a feed notice opens the live detail and version history in a right-hand inspector. Native and narrower web layouts open the announcement stack route.

---

## 3. Bouncy Spring Physics Specification (`src/theme/motion.ts`)

Use **`react-native-reanimated` (v4.5+)** and **`react-native-gesture-handler`** for fluid 60/120fps animations across iOS, Android, and Web. Always check `useReducedMotion()`.

### Standard Spring Presets

```ts
export const SPRINGS = {
  // Tactile card press & chip selection — lively bounce without overshoot nausea
  bouncy: { damping: 13, stiffness: 240, mass: 0.8 },
  // Snappy drawer, modal, and segmented control transitions
  snappy: { damping: 18, stiffness: 320, mass: 0.7 },
  // Gentle list entrance and accordion expansion
  gentle: { damping: 20, stiffness: 180, mass: 0.9 },
} as const;
```

### Required Micro-Interactions

1. **`BouncyPressable` Component:** Wraps every card, chip, and button. Scales down to `0.97` on `onPressIn` (`withSpring(0.97, SPRINGS.snappy)`) and rebounds with `withSpring(1, SPRINGS.bouncy)` on `onPressOut`, triggering `expo-haptics` (`ImpactFeedbackStyle.Light` on native).
2. **Staggered Feed Entrance:** Announcement cards enter with `FadeInDown.delay(index * 45).springify().damping(15).stiffness(210)` and smoothly reflow via `LinearTransition.springify().damping(16)` when category filters change.
3. **Bouncy Category Filter Bar:** Active pill slides and scales with a spring rebound; tapping a category immediately filters the feed with layout animation.
4. **Expandable Version Diff Accordion:** Tapping `v2 · Updated 15m ago` expands the `Before → After` comparison box with spring height/opacity transition.
5. **Realtime Toast Banner:** When Supabase Realtime receives a new/updated announcement, a crisp top notification pill drops in with `SPRINGS.bouncy`.

---

## 4. Directory Structure (Expo SDK 57 Universal App)

```text
campus-pulse/
├── master_plan_for_codex_antigravity.md
├── package.json
├── app.json
├── tsconfig.json
├── babel.config.js
├── .env.example
├── supabase/
│   ├── migrations/
│   │   ├── 0001_initial_schema.sql      # Core schema, triggers, RLS, and storage
│   │   ├── 0002_sync_demo_profiles.sql  # Historical migration
│   │   ├── 0003_realtime_announcement_attachments.sql
│   │   └── 0003_role_requests.sql       # Student-only registration and staff approval
│   ├── functions/
│   │   └── register-user/index.ts       # Server-side account creation
│   └── seed.sql                         # Campus catalogs and legacy sample notice fixtures
├── scripts/
│   └── bootstrap-db.mjs                 # Legacy development bootstrap
└── src/
    ├── app/                             # Expo Router v57 file-based routes (Mobile + Web)
    │   ├── _layout.tsx                  # Root providers: Fonts, GestureHandler, SafeArea, AuthProvider
    │   ├── (auth)/
    │   │   ├── login.tsx                # Email/password sign-in
    │   │   └── signup.tsx               # Student registration via register-user
    │   ├── (tabs)/
    │   │   ├── _layout.tsx              # Adaptive layout: Bottom Tab Bar (<900px) / Left Sidebar (>=900px)
    │   │   ├── index.tsx                # Personalized Feed + Search + Category Chips + Conflict Banners
    │   │   ├── calendar.tsx             # Integrated Deadline Tracker & Monthly/Agenda Calendar
    │   │   ├── queries.tsx              # Student Query Submission (Students) / Query Triage Queue (Office Staff)
    │   │   ├── publish.tsx              # Faculty/Staff/Admin Publishing Dashboard & Quick Composer
    │   │   ├── admin.tsx                # System Admin Console (User Role & Verification Manager, Master Notices, Stats)
    │   │   └── profile.tsx              # Academic Filters (Course/Sem/Dept), Notification Toggles, Saved Deadlines
    │   └── announcement/
    │       ├── [id].tsx                 # Full Detail, Attachments Download, Update History Diff Timeline
    │       └── editor.tsx               # Create or Edit Announcement modal/screen (Verified Staff & Admins)
    ├── components/
    │   ├── ui/
    │   │   ├── BouncyPressable.tsx
    │   │   ├── StatusBadge.tsx
    │   │   ├── CategoryChip.tsx
    │   │   ├── AuthorityTag.tsx
    │   │   └── EmptyState.tsx
    │   ├── announcements/
    │   │   ├── AnnouncementCard.tsx
    │   │   ├── ConflictAlertBanner.tsx
    │   │   ├── VersionHistoryTimeline.tsx
    │   │   └── AttachmentList.tsx
    │   ├── admin/
    │   │   ├── UserRoleRow.tsx
    │   │   └── CampusStatsGrid.tsx
    │   └── queries/
    │       ├── QueryCard.tsx
    │       └── QueryComposerModal.tsx
    ├── lib/
    │   ├── supabase.ts                  # Typed Supabase client (expo-secure-store on native, localStorage on web)
    │   ├── database.types.ts            # Full TypeScript types matching 0001_initial_schema.sql
    │   └── conflictDetector.ts          # Client-side helper to group & highlight conflicting official notices
    ├── providers/
    │   └── AuthProvider.tsx             # Session state and profile hydration
    └── theme/
        ├── tokens.ts                    # Colors, spacing (8px grid), typography, shadows
        └── motion.ts                    # Reanimated spring constants & layout presets
```

---

## 5. Step-by-Step Build Instructions for Codex / Antigravity

Execute these phases sequentially. Do not skip verification steps.

### Phase 1: Project Initialization (Expo SDK 57 — Zero Docker)

1. Initialize the project targeting **Expo SDK 57** (`expo@^57.0.9`):
   ```bash
   npx create-expo-app@latest . --template blank-typescript
   npx expo install expo@~57.0.9 expo-router react-native-safe-area-context react-native-screens expo-linking expo-constants expo-status-bar
   npx expo install react-native-reanimated react-native-gesture-handler react-native-worklets
   npx expo install expo-font @expo-google-fonts/plus-jakarta-sans @expo-google-fonts/jetbrains-mono
   npx expo install expo-secure-store expo-document-picker expo-file-system expo-sharing expo-haptics expo-web-browser
   npm install @supabase/supabase-js lucide-react-native date-fns
   ```
2. Configure `app.json`:
   * Set `"scheme": "campuspulse"`
   * Set `"web": { "bundler": "metro", "output": "single" }`
   * Enable `"experiments": { "typedRoutes": true }`
3. Configure `babel.config.js` with `'react-native-reanimated/plugin'` as the last plugin, and ensure `app.json` / Metro handles worklets cleanly on SDK 57.
4. Create `.env.example` and `.env` (gitignored) with:
   ```env
   EXPO_PUBLIC_SUPABASE_URL=https://YOUR_PROJECT_ID.supabase.co
   EXPO_PUBLIC_SUPABASE_ANON_KEY=YOUR_SUPABASE_ANON_KEY
   ```

---

### Phase 2: Automatic Supabase Database, Triggers, RLS & Seed Setup

Create `supabase/migrations/0001_initial_schema.sql` and `supabase/seed.sql` so the entire database, automatic version-history trigger, storage bucket, and RLS policies are created in **one single execution** (either via `npx supabase db push` using Supabase CLI without Docker, or pasted once into the Supabase Dashboard SQL Editor).

#### Required Database Schema (`supabase/migrations/0001_initial_schema.sql`)

Include the following exact structures in `0001_initial_schema.sql`:

1. **Enums & Extensions:**
   * Enable `pgcrypto` and `pg_trgm`.
   * `user_role`: `'student'`, `'faculty'`, `'dept_coordinator'`, `'office_staff'`, `'admin'`
   * `announcement_status`: `'current'`, `'updated'`, `'expired'`, `'archived'`
   * `query_status`: `'pending'`, `'in_review'`, `'resolved'`

2. **Tables:**
   * `departments (id uuid pk, code text unique, name text)`
   * `courses (id uuid pk, department_id uuid fk, code text unique, name text, total_semesters int)`
   * `categories (id uuid pk, slug text unique, name text, icon text, color_hex text, sort_order int)`
   * `profiles`:
     * `id uuid pk references auth.users on delete cascade`
     * `full_name text not null`
     * `email text not null`
     * `role user_role not null default 'student'`
     * `is_verified boolean not null default true`
     * `designation text null`
     * `department_id uuid references departments(id) null`
     * `course_id uuid references courses(id) null`
     * `semester int null`
     * `notification_prefs jsonb default '{"exams":true,"timetable":true,"assignments":true,"fees":true,"forms":true,"events":true,"holidays":false}'::jsonb`
     * `created_at timestamptz default now()`
   * `announcements`:
     * `id uuid pk default gen_random_uuid()`
     * `title text not null`
     * `body text not null`
     * `category_id uuid references categories(id)`
     * `publisher_id uuid references profiles(id)`
     * `department_id uuid references departments(id) null`
     * `course_id uuid references courses(id) null` (NULL = applies to all courses)
     * `semester int null` (NULL = applies to all semesters)
     * `event_date date null`
     * `event_time text null`
     * `location text null`
     * `deadline_at timestamptz null`
     * `expires_at timestamptz null`
     * `status announcement_status default 'current'`
     * `authority_level int default 1` (`1`=Faculty, `2`=Dept Coordinator, `3`=Admin Office, `4`=Exam Office / System Admin)
     * `conflict_key text null` (normalized subject/event key e.g. `sem5-internal-assessment` to auto-detect conflicting official notices)
     * `version_number int default 1`
     * `last_change_summary text null`
     * `view_count int default 0`
     * `search_vec tsvector generated always as (to_tsvector('english', coalesce(title,'') || ' ' || coalesce(body,'') || ' ' || coalesce(location,''))) stored`
     * `created_at timestamptz default now()`, `updated_at timestamptz default now()`
   * `announcement_versions`:
     * `id uuid pk default gen_random_uuid()`
     * `announcement_id uuid references announcements(id) on delete cascade`
     * `version_number int not null`
     * `changed_by uuid references profiles(id)`
     * `change_summary text not null`
     * `diff_json jsonb not null` (stores `{ field: { old, new } }`)
     * `snapshot jsonb not null`
     * `created_at timestamptz default now()`
   * `announcement_attachments`:
     * `id uuid pk default gen_random_uuid()`
     * `announcement_id uuid references announcements(id) on delete cascade`
     * `file_name text not null`, `file_url text not null`, `file_size_bytes bigint`, `mime_type text`, `created_at timestamptz default now()`
   * `saved_deadlines (user_id uuid fk, announcement_id uuid fk, created_at timestamptz, primary key (user_id, announcement_id))`
   * `announcement_reads (user_id uuid fk, announcement_id uuid fk, read_at timestamptz, primary key (user_id, announcement_id))`
   * `student_queries`:
     * `id uuid pk default gen_random_uuid()`
     * `student_id uuid references profiles(id)`
     * `category_id uuid references categories(id)`
     * `announcement_id uuid references announcements(id) null`
     * `subject text not null`
     * `description text not null`
     * `status query_status default 'pending'`
     * `staff_response text null`
     * `resolved_by uuid references profiles(id) null`
     * `created_at timestamptz default now()`, `updated_at timestamptz default now()`

3. **Automatic PostgreSQL Triggers (Zero-Backend-Server Automation):**
   * **`handle_new_auth_user` Trigger:** Creates a verified student profile for each new account, validates academic metadata against the catalogs, and sets the role in the database.
   * **`role_requests`:** Stores the requested staff role, department, designation, status, and review metadata. Each student can have one pending request. RLS restricts student reads to their own requests and review to administrators. The review trigger updates the profile and records the reviewer and timestamp in the same transaction.
   * **`handle_announcement_insert` Trigger:** Automatically inserts `version_number = 1` (`"Original publication"`) into `announcement_versions` whenever a new announcement is created.
   * **`handle_announcement_update` Trigger (`BEFORE UPDATE`):** Compares `OLD` vs `NEW` for `title`, `body`, `event_date`, `event_time`, `location`, `deadline_at`, `status`. If any substantive field changed:
     * Increments `NEW.version_number = OLD.version_number + 1`
     * Sets `NEW.status = 'updated'` (unless explicitly changed to `'expired'` or `'archived'`)
     * Builds a human-readable `NEW.last_change_summary` (e.g., `"Room: B-204 → C-301"`)
     * Inserts a complete diff row into `announcement_versions` automatically.
   * **`increment_announcement_view` RPC Function:** Safe `SECURITY DEFINER` Postgres function `increment_view(p_announcement_id uuid)` that records unique user read in `announcement_reads` and increments `view_count`.

4. **Supabase Storage Bucket & Policies:**
   * Automatically create public bucket `'campus-attachments'` via `insert into storage.buckets (id, name, public) values ('campus-attachments', 'campus-attachments', true) on conflict do nothing;`.
   * Storage RLS: Public `SELECT` on `'campus-attachments'`; Authenticated `INSERT`/`UPDATE` for verified users with roles `faculty`, `dept_coordinator`, `office_staff`, `admin`.

5. **Row Level Security (RLS):**
   * Enable RLS on all tables.
   * `announcements`: Authenticated users can `SELECT`; only `admin` OR users with `is_verified = true` and role in `('faculty', 'dept_coordinator', 'office_staff', 'admin')` can `INSERT` and `UPDATE`.
   * `announcement_versions`: Authenticated users can `SELECT`; inserts handled by trigger.
   * `student_queries`: Students can `INSERT` their own queries and `SELECT` their own queries; verified `office_staff`, `dept_coordinator`, and `admin` can `SELECT` all queries and `UPDATE` status/response.
   * `profiles`: Authenticated users can `SELECT` all profiles; users can `UPDATE` their own `full_name`, `department_id`, `course_id`, `semester`, `notification_prefs` (cannot self-escalate `role` or `is_verified`); `admin` users can `UPDATE` any user's `role` and `is_verified`.

6. **Seed Data (`supabase/seed.sql`):**
   * Seed realistic departments (`Computer Science & Data Science`, `Examination Cell`, `Student Services & Admissions`, `Campus IT & Administration`), courses (`MScI Data Science`, `B.Sc. Computer Science`), and 8 categories (`Exams`, `Timetable`, `Assignments`, `Fees`, `Forms`, `Events`, `Holidays`, `Results`).
   * The historical sample notice fixtures depend on legacy demo publishers. Production setup uses the catalog seed. The legacy bootstrap rejects demo provisioning after the role request migration is installed.

---

### Phase 3: Production Authentication and Role-Based UI

1. **Authentication (`src/app/(auth)`)**
   * Sign in with email and password or create an account with a name, email, password, department, course, and semester.
   * Signup calls the `register-user` Edge Function. The function validates registration data and creates the confirmed Auth user with server-side credentials. The app then signs in with the submitted credentials.
   * Students can submit a staff request from Profile and track its status there. Administrators review pending requests in the Admin Console.

2. **System Admin Console (`src/app/(tabs)/admin.tsx` — visible to `role === 'admin'`):**
   * **Campus Overview Stats (`CampusStatsGrid.tsx`):** Live metric cards showing Total Users (broken down by Student / Faculty / Office Staff / Admin), Active vs. Updated vs. Expired Announcements, and Pending vs. Resolved Queries.
   * **Staff Role Requests:** Approve or reject pending requests. The account directory supports administrative role and verification management subject to database controls.
   * **Master Notice & Conflict Moderation:** View all announcements across every department, resolve flagged `conflict_key` clashes by archiving superseded notices, or force-edit/archive any announcement.

3. **Personalized Feed (`src/app/(tabs)/index.tsx`):**
   * Header with institutional wordmark, a Live pill with an emerald dot when subscribed and a slate dot while reconnecting, and **"My Course Only" vs. "All Campus"** segmented toggle.
   * Instant debounced search bar (queries Supabase `search_vec` + `ilike` fallback).
   * Horizontal bouncy category filter bar (`All`, `Exams`, `Timetable`, `Assignments`, `Fees`, `Forms`, `Events`, `Holidays`).
   * Automatic **Conflict Detection** grouping: whenever fetched announcements share a non-null `conflict_key` with differing `event_date` or `location`, render `ConflictAlertBanner` above them highlighting the authoritative source (`Exam Office > Admin Office > Dept > Faculty`).
   * `AnnouncementCard`: Shows Status Badge (`CURRENT` / `UPDATED` / `EXPIRED`), Category pill, bold Title, Date/Time/Location metadata in `JetBrainsMono`, inline amber diff pill if updated (`⚡ Room: B-204 → C-301`), Publisher badge (Name + Role + Dept), attachment count, and Bookmark deadline button.

4. **Announcement Detail & Immutable History (`src/app/announcement/[id].tsx`):**
   * Calls `increment_view` RPC on mount.
   * Full structured metadata grid (Category, Date, Time, Room/Venue, Target Course & Semester, Deadline countdown).
   * Publisher Verification Card (Avatar initials, Name, Designation, Authority Level).
   * Direct PDF/Form Attachment cards (`AttachmentList.tsx`) with one-tap download/open via `expo-web-browser` / `expo-sharing`.
   * **Version History Timeline (`VersionHistoryTimeline.tsx`):** Chronological vertical timeline (`v2`, `v1`) displaying exact `Before → After` field diffs, editor name, and timestamp.
   * "Edit Announcement" button visible to the author, Dept Coordinators, and Admins.

5. **Create & Edit Composer (`src/app/announcement/editor.tsx` & `src/app/(tabs)/publish.tsx`):**
   * Available to verified `faculty`, `dept_coordinator`, `office_staff`, and `admin` users (shows clear verification status notice if an unverified newly-registered staff member opens it).
   * Structured form: Title, Category, Target Course (`All Courses` or specific), Target Semester (`All` or `1–8`), Event Date, Event Time, Room/Location, Deadline Date, Conflict Key (optional auto-slug), Body text, and File Attachment picker (`expo-document-picker` uploading directly to Supabase Storage bucket `campus-attachments`).
   * Editing an existing notice automatically triggers the Postgres diff & version bump without extra client complexity.
   * Publisher Dashboard (`publish.tsx`) shows total notices published, total student views, quick status actions (`Mark Expired`, `Archive`), and one-tap `Edit`.

6. **Integrated Deadline Calendar (`src/app/(tabs)/calendar.tsx`):**
   * Interactive monthly grid with previous and next controls and one dot per deadline category on each date.
   * Toggle between **All Relevant** and **My Saved Deadlines**.
   * Tapping a date filters the deadline list below.

7. **Student Query & Front-Desk Triage Module (`src/app/(tabs)/queries.tsx`):**
   * **Student View:** Submit a structured query (Category, optional linked Announcement, Subject, Description) and track live status (`PENDING` → `IN REVIEW` → `RESOLVED`) with official staff replies—eliminating repetitive counter visits.
   * **Office Staff / Coordinator / Admin View:** Filterable Triage Queue (`Pending`, `In Review`, `Resolved`) where authorized staff can write an official response and mark queries `Resolved` in one tap, updating the student's screen in real time via Supabase Realtime.

8. **Profile, Filters & Notification Preferences (`src/app/(tabs)/profile.tsx`):**
   * Edit academic profile (`Course`, `Semester`, `Department`) which immediately updates the personalized feed.
   * Per-category notification toggles (`Exams`, `Timetable`, `Assignments`, `Fees`, `Forms`, `Events`, `Holidays`) persisted to `profiles.notification_prefs`.
   * Saved Deadlines shortcut and Sign Out / Switch Account button.

---

## 6. Verification & Local Run Checklist (Zero Hosting / Zero Docker)

Before finishing, the agent must verify:

1. `npx tsc --noEmit` passes with **0 TypeScript errors**.
2. `npx expo-doctor` passes with **0 dependency mismatches** for Expo SDK 57.
3. For a fresh Supabase environment, apply the four checked-in migration files in order using the SQL Editor, then apply `supabase/seed.sql` and deploy `register-user`. The two migration files with prefix `0003` are separate SQL steps.
4. Confirm registration creates a student profile. Submit a staff role request in Profile, then sign in with an existing authorized administrator account and verify approval grants the requested role.
5. Running `npx expo start --web` renders the responsive desktop sidebar + feed cleanly at `http://localhost:8081` with bouncy animations and zero console errors.
6. Running `npx expo start` opens cleanly in **Expo Go (SDK 57)** on iOS/Android with tactile spring interactions.
