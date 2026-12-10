# SECURITY DEFINER RPC allowlist

Last reviewed: 2026-08-25

This allowlist documents every `public` SECURITY DEFINER function intentionally executable by the `authenticated` API role. These functions run with elevated database privileges, so each must pin `search_path`, derive the caller from `auth.uid()` or the database-backed role helper, validate all identifiers, and expose only the minimum required result.

## Identity and self-service

- `ensure_user_profile()` — creates or returns only the caller's profile after allowlist and tombstone checks.
- `update_student_profile(text, smallint, text, text, text, text, boolean, text, text, text)` — updates the caller's allowed student fields; privileged columns are rejected.
- `record_privacy_consent(text)` — records the caller's consent version and timestamp.
- `submit_profile_for_verification(text, smallint, text, text)` — submits the caller's completed profile.
- `resubmit_for_verification()` — returns the caller's rejected profile to the pending workflow.
- `set_email_preferences(boolean)` — updates only the caller's subscription preference.
- `issue_attendance_pass(boolean)` — issues or rotates only the caller's attendance credential.
- `is_account_deletion_tombstoned()` — checks only the caller's identity tombstone state.
- `get_user_role()` — returns the current caller's database-backed role for RLS and server authorization.

## Messaging and dashboard

- `ensure_conversation()` — creates or returns the caller's support conversation.
- `mark_conversation_messages_read_by_student(uuid)` — marks only messages in the caller's conversation as read by the student.
- `list_concern_conversations(text, boolean, integer, integer)` — returns student names and a 160-character preview per conversation to DevCom, officers and Welfare. RLS keeps other people's profiles private, so an invoker function cannot name the student.
- `list_account_concerns(boolean, integer, integer)` — returns account-help notes with the sender's name to the same three roles.
- `start_concern_conversation(uuid)` — creates or returns a student's conversation for the same three roles; RLS lets only the student insert one.
- `get_admin_dashboard()` — returns the role-filtered summary shown on the admin dashboard.
- `list_accounts(text, text, text, text, integer, text, text, integer, integer)` — returns one filtered page of accounts to the DevCom Head only, without contact numbers, IP addresses or attendance credentials.
- `list_admin_audit(integer, text[], uuid, timestamptz, timestamptz)` — returns 20 audit entries with names to the DevCom Head only; the log itself lives in `internal`, which no API role can read.
- `mark_messages_read_by_admin(uuid[])` — allows the authorized message team to mark the supplied message IDs as read.
- `get_dashboard_unread_counts()` — returns role-filtered aggregate counts without exposing message bodies or profiles.

## Registration and verification

- `register_for_event(uuid, uuid, jsonb)` — registers the caller, or an authorized registration coordinator, while enforcing capacity, the event's form and file ownership, and queueing one ticket email.
- `add_event_form_file(uuid, text, text, text, integer)` — records a file the caller is about to attach to an open form that asks for one, at most 20 a day; `remove_event_form_file(uuid)` forgets the caller's own file while it is on no sent form.
- `submit_event_evaluation(uuid, jsonb)` — stores an attendee's answers once, in an `internal` table that holds no name or time; `get_event_evaluation(uuid)` gives DevCom and Content the answers per question, and only after five students answered.
- `save_event_form(uuid, text, jsonb, boolean, text)` — lets DevCom and Content write an event's form, refuses to drop answered questions, and records it in the audit log.
- `check_in_pass(uuid, uuid, text, text)` — one scan at the door of one event for DevCom and Registration: a ticket for another event is refused without a trace.
- `list_event_registrants(uuid, text, text, text, integer, integer)` and `set_registration_status(uuid[], text)` — one event's registrants with their answers, and marking them attended, cancelled or back on the list, for DevCom and Registration; changes are audited.
- `check_in_audience(uuid, text)` — validates a server-issued attendance token and atomically records event attendance.
- `lookup_attendance_profile(text)` — returns the scanner's minimum profile projection after verifying the caller's scanner role.
- `lookup_event_registration(uuid)` — returns the scanner's minimum event-registration projection after verifying the caller's scanner role.
- `check_in_event_registration(uuid)` — atomically checks in an event registration after verifying the caller's scanner role.
- `resolve_attendance_pass(text)` — returns only the identity fields required by the scanner; it never returns the reusable token.
- `check_in_registration(uuid)` — validates a registration ticket and atomically records attendance.
- `list_pending_verifications(text, integer, integer)` — returns the minimum pending-verification projection to DevCom and Welfare (kept for the previous release).
- `list_verifications(text, text, text, integer, text, text, integer, integer)` — returns one filtered, sorted page of student submissions to DevCom and Welfare.
- `list_registration_admin_rows(text, uuid, integer, integer)` — returns a paginated registration projection and aggregate counts to authorized registration staff.
- `admin_approve_user(uuid)` — approves a pending profile and queues its notification after a role and rate-limit check.
- `admin_approve_users(uuid[])` — approves up to 50 waiting student submissions after a role and rate-limit check.
- `admin_reject_user(uuid, text)` — rejects a pending profile and queues its escaped reason after a role and rate-limit check.

## Restricted DevCom operations

- `activate_theme(uuid, text, text, text, text)` - atomically activates the requested theme after verifying the DevCom role.
- `swap_faq_order(uuid, text)` - reorders an FAQ after verifying the DevCom or content-committee role.
- `swap_officer_order(uuid, text)` - reorders an officer after verifying the DevCom role.

- `list_loadtest_account_ids()` — returns only IDs matching the documented load-test cleanup rules to the DevCom head.
- `list_pending_account_deletions(integer)` — returns bounded deletion work to the DevCom head.

Any new authenticated SECURITY DEFINER function requires a migration, a behavior-level database test, an entry in this allowlist, and a reviewer-confirmed reason that RLS or an invoker function cannot safely implement the workflow.
