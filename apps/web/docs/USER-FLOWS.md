# LOKUA 1.0 — Routes and user flows

[Overview](../README.md) · [Architecture and data flow](ARCHITECTURE.md)

## 1. Screen map

| Route                              | Screen / access                                                                                 |
| ---------------------------------- | ----------------------------------------------------------------------------------------------- |
| `/`                                | Public event feed, authenticated recommendations, list/map, search and filters                  |
| `/events/[slug]`                   | Event detail; content and actions depend on viewer, age, event and participation state          |
| `/organizers/[id]`                 | Organizer summary, rating, reviews and completed event history                                  |
| `/login`                           | Password, passkey and Google authentication                                                     |
| `/register`                        | Email verification signup, consent, passkey or password; Google registration                    |
| `/auth/callback`                   | Authentication return and continuation                                                          |
| `/reset-password`                  | Email password reset                                                                            |
| `/onboarding`                      | Mandatory profile questionnaire for new members                                                 |
| `/account`                         | Account dashboard, my events, notifications entry, logout                                       |
| `/account/profile`                 | Profile, photos, credentials, passkeys, theme selection, email preferences, deletion and blocks |
| `/account/confirm-email`           | Confirm requested change to the current email                                                   |
| `/account/restore`                 | Restore an account from a valid recovery link                                                   |
| `/account/notifications`           | Notifications and unread messages                                                               |
| `/account/applications?event=<id>` | Organizer's application queue and applicant profiles                                            |
| `/events/new`                      | Create event, resume `?draft=<id>` or edit `?edit=<id>`                                         |
| `/admin`                           | Administrator moderation, account actions, dictionaries and statistics                          |
| `/terms`, `/privacy`               | Legal pages                                                                                     |

Unmatched routes and unexpected errors have dedicated application states. Canonical event links use a slug; older UUID-based links redirect when the event is available.

## 2. Navigation and access model

```mermaid
flowchart TD
    feed[Event discovery]
    event[Event page]
    profile[Organizer profile]
    login[Login / registration]
    onboarding[Onboarding]
    account[My events]
    editor[Event editor]
    requests[Applications]
    inbox[Notifications]
    settings[Profile and settings]
    admin[Moderation]
    feed <--> event
    event <--> profile
    feed --> login
    event -->|Join as guest| login
    login -->|New account| onboarding
    login -->|Returning member| account
    onboarding -->|Default| feed
    onboarding -->|Pending event| event
    onboarding -->|Pending editor| editor
    account --> editor
    account --> settings
    account --> inbox
    account --> requests
    inbox --> event
    inbox --> requests
    editor --> event
    account -->|Admin role| admin
```

| Capability                           | Guest                   | Completed member                                        | Organizer / approved member                            | Admin                      |
| ------------------------------------ | ----------------------- | ------------------------------------------------------- | ------------------------------------------------------ | -------------------------- |
| Browse visible events and public map | Yes                     | Age- and block-filtered                                 | Yes, subject to visibility                             | Administrative access      |
| View organizer summary and reviews   | Public summary          | Age/access-aware summary                                | Full profile in eligible participant contexts          | Administrative access      |
| View exact address or online link    | Hidden                  | Hidden for outsiders                                    | Available when eligible                                | Administrative access      |
| Join or apply                        | Login required          | Subject to age, time, account status and capacity       | Can withdraw when allowed; organizer manages own event | Managed by API role rules  |
| Create event                         | Login required          | Verified, completed profile, age 16+                    | Manage own events                                      | Administrative moderation  |
| Comment                              | Read visible discussion | Verified, completed active profile                      | Organizer can moderate own discussion                  | Archived moderation access |
| Review                               | Sign-in required        | Available to eligible approved participants after event | Organizer replies and pins received reviews            | Moderation access          |
| Report or block                      | Login required          | Available within account access rules                   | Available within account access rules                  | Moderation queue           |

Age-restricted events remain subject to the backend visibility matrix. Ages 14–15 can participate in eligible events; ages 16–17 can organize events with permitted age restrictions. A completed, email-verified active profile is required for writes such as participation and discussion.

## 3. User scenarios

### A. Guest discovers an event and joins

Related requirements: FR-FEED-01–08, FR-PAGE-01–04, FR-AUTH-01–04, FR-ONB-01–04, FR-JOIN-01–02.

1. Open the feed or a shared canonical event URL. The feed has the guest city default of Kyiv.
2. Search or apply filters; optionally open the map or allow geolocation for distance sorting.
3. Open the event, inspect its facts, organizer reviews, seat count and participation mode. Offline events offer safety guidance.
4. Select «Іду» or «Подати заявку». A guest is redirected to login with the original event as the return destination.
5. After authentication and completed onboarding, continue to the original event. Select free entry or submit a request with an optional message up to 300 characters.
6. The event detail reloads with the updated participation status and count. Approved members receive access to the eligible meeting details. A full free-entry event shows a disabled «Місць немає» action.

### B. Create an account and complete onboarding

Related requirements: FR-AUTH-01–08, FR-ONB-01–04.

1. Start registration using email. Open the proof link from the email and accept the terms before creating a passkey or password. The registration screen supports resend and Google signup with consent.
   The registration email request returns the same neutral response for existing and new email addresses. An account is created only after proof of mailbox ownership or a verified Google registration with terms accepted.
2. Complete the profile steps in order: birth date, name/main photo, city, at least three interests, optional bio/languages/social links.
3. The API validates the minimum age of 14, the questionnaire and image constraints. An incomplete profile is redirected to onboarding when opening protected screens.
4. Finish the questionnaire. The default destination is the feed with «За твоїми інтересами»; a pending event or editor destination is retained.
5. Returning users can sign in by configured authentication method and use password reset or profile credential controls as needed.

### C. Manage profile and account settings

Related requirements: FR-PROF-01–05, FR-AUTH-03, 05–07, FR-SAFE-02.

1. Open «Мої події» and «Редагувати профіль».
2. Update name, city, interests, bio, languages and social links. Birth date is read-only with a support hint.
3. Add or remove profile photos within the 1–3 limit, and choose the main photo.
4. Add a passkey, change password or start a confirmed change of email. Manage seasonal theme, mail preferences and blocked users.
5. To delete the account, follow the confirmed deletion flow. The backend cancels future organized events and allows recovery for 30 days before permanent personal-data cleanup. Open the recovery link to restore within the allowed period.

### D. Organize, publish and maintain an event

Related requirements: FR-EVT-01–09, FR-PAGE-04.

1. A verified, completed profile aged 16+ can open «Створити подію».
2. Enter main information, choose a category, add tags, description and media. Optionally request assistant suggestions from a written description and review the fields.
3. Enter start/end time, format, address or online link. For an offline event, confirm a location through the city-scoped venue picker, geocoding or a map selection.
4. Set capacity, free/request participation mode, permitted age restriction, cost and what participants should bring.
5. Preview and save a draft or publish. The API enforces publication times, age limits, media and event quotas. A draft can be reopened under «Чернетки».
6. From the event or account dashboard, edit information and retained photos; participant-facing changes generate notifications when required. The API protects restricted fields and capacity.
7. Cancel with a reason or delete when the event is eligible. Use «Створити ще раз» to make an independent draft with dates cleared, and share the canonical URL after publication.

### E. Review applications and participation

Related requirements: FR-JOIN-01–06, FR-MY-01–02, FR-NOTIF-01–04.

1. An organizer opens «Заявки на подію» from my events or a notification.
2. Review the applicant's questionnaire and optional request message, then approve or decline.
3. Approval updates the available capacity and informs the participant. Pending requests remain separate from approved seat counts.
4. The participant can withdraw before event start; the organizer can remove an approved member with an optional reason. The UI reports time-overlap warnings and API conflicts.
5. My events groups records under «Іду», «Заявки», «Організовую», «Чернетки», «Минулі» according to eligibility and status.
6. The API lifecycle handles full and completed statuses, unconsidered requests at startup, notifications and reminders.

### F. Discuss an event and leave feedback

Related requirements: FR-DISC-01–04, FR-REV-01–05.

1. A member with an active, verified and complete profile opens a visible ongoing/future event and sends a comment or one-level reply.
2. Authors can edit/delete their own comments. Organizer comments have a label and the organizer can remove comments for their event.
3. After event completion, discussion is archived for administrative access and the completed event shows reviews.
4. An eligible approved participant can submit one review with 1–5 stars and optional text up to 1000 characters during the seven-day review window, and edit within the same window.
5. The organizer can reply once and pin up to three reviews. The profile shows review count, rating after three or more evaluations, pinned reviews and event history. Future event pages include organizer review previews.

### G. Notifications

Related requirements: FR-NOTIF-01–04.

1. Open «Сповіщення» from the account area and inspect the unread count.
2. Follow a notification link to the event or application queue, or mark the notification as read.
3. The backend schedules reminders roughly 24 hours before the event and after completion for review prompts. Critical notifications also dispatch email according to the API rules and the user's email preferences.

### H. Safety and administration

Related requirements: FR-SAFE-01–02, FR-ADM-01–06.

1. A completed member can report an event, comment, review or profile through the content action, selecting a reason and supplying details where required.
2. Block a user from an eligible profile/participant context. Reverse the block from account settings. The API restricts visibility and participation based on blocking and moderation rules.
3. An administrator opens `/admin`, filters the report queue, claims a report, evaluates content and resolves or rejects it. The API supports hiding and restoring moderated content.
   `RESOLVED` and `REJECTED` are terminal report statuses; `REJECTED` represents a dismissed complaint.
4. Administrators can restrict or restore an account, correct a birth date with an audit reason, maintain dictionaries and inspect statistics. Temporary blocks expire through the backend worker.
5. The administration screen exposes API health and database readiness checks; archived discussion is accessible through administrative event review.

## 4. Status transitions

### Current privacy and participation rules

The exact venue and online URL are available to the organizer, administrator and eligible approved participants. The public map and outsider event details use approximate coordinates. The legacy `hideExactAddress` field in the API and database also controls whether another organizer may reuse a referenced venue, so removing it requires migrating that behavior and existing records.

The public organizer summary and event/person previews expose basic identification and the main avatar subject to visibility and account status. The full participant profile (calculated age, additional photos, languages, interests, bio and HTTP(S) social links) is available in the organizer's application queue or participant roster and to eligible approved participants in that roster. Self-service profile access is authenticated. The date of birth itself is never a roster field. Additional restrictions for minors in the roster require product approval.

An active, verified member must complete onboarding to comment. Approved participants retain their recorded place when a user block is created; the block affects discovery and new participation eligibility. Voluntary withdrawal permits an eligible later application or free join. New entries use the current participation mode. Existing pending applications retain their original entry mode and can be approved or rejected by the organizer, subject to eligibility and available capacity.

An administrator's birth-date correction synchronizes an unfinished questionnaire once its date step has been completed. The existing age checks prohibit completing onboarding, joining or organizing below the applicable age limit. Policy for account access and existing bookings after an under-14 correction remains subject to product approval.

The following diagrams describe the visible lifecycle. Backend policy determines which transitions are allowed, including ownership, time and capacity.

```mermaid
stateDiagram-v2
    [*] --> Draft
    Draft --> Published: publish
    Published --> Full: capacity reached
    Full --> Published: a place becomes available
    Published --> Completed: event ends
    Full --> Completed: event ends
    Published --> Cancelled: cancel
    Full --> Cancelled: cancel
    Draft --> [*]: delete
    Published --> [*]: eligible delete
```

```mermaid
stateDiagram-v2
    [*] --> Approved: free join
    [*] --> Pending: request
    Pending --> Approved: approve
    Pending --> Rejected: decline
    Pending --> NotConsidered: event starts
    Approved --> CancelledByUser: withdraw
    Pending --> CancelledByUser: withdraw
    Approved --> RemovedByOrganizer: remove
    CancelledByUser --> Pending: eligible request again
    CancelledByUser --> Approved: eligible free join again
```

## 5. Browser acceptance checklist

- Exercise each scenario with representative guest, adult, teen, organizer, participant and administrator accounts in local or stage data.
- Test mobile, tablet, desktop and the four season choices. Check keyboard focus, screen-reader labels, form validation, loading and error states.
- Verify transitions at event capacity, event start/end and the review deadline. Check hidden event, account block, exact-address privacy and protected routes.
- Confirm that refresh after an expired session preserves the user's authorized action and that unauthenticated users return to the intended safe route.
- Verify real signup email, Google and passkey on configured providers; verify sharing previews against a public HTTPS deployment.

See the API business-rule tests and [quality commands](../README.md#quality-and-development-commands) for automated checks. Performance and accessibility acceptance targets require representative browser measurements.
