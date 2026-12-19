# S6-12 — Medication Reminder Workflow Preview

## Walkthrough

The preview is available from **Ana Sayfa → İlaç Hatırlatıcı Prototipi**. It
opens a daily reminder list for the synthetic **Örnek İlaç**. Choose
**Hatırlatma saati seç**, adjust the hour or minutes, then select
**Hatırlatıcıyı Onayla** to return to the list with the simulated reminder.
Returning to Ana Sayfa and reopening the preview starts with an empty list.

The scheduling form and list display this notice:

> Bu ekran bir prototiptir. Gerçek hatırlatma oluşturulmaz ve bildirim gönderilmez.

### Screenshots

1. Preview entry point on Ana Sayfa: [reminder-entry.png](./screenshots/reminder-entry.png)
2. Scheduling form: [reminder-scheduling-form.png](./screenshots/reminder-scheduling-form.png)
3. Selected time (09:15): [reminder-time-selection.png](./screenshots/reminder-time-selection.png)
4. Daily list with the simulated reminder: [reminder-daily-simulated.png](./screenshots/reminder-daily-simulated.png)

## Requirement traceability

- **Plan:** S6-12
- **Jira issue:** SCRUM-138
- **Statement of Work:** §7.2, p.36; §8.4, p.43
- **Functional requirements:** FR-6.1–6.5, p.31
- **Related Jira:** SCRUM-99
- **Implementation:** The Home shortcut enters the prototype; the reminder
  screen uses the synthetic medication and a local time selector. Confirmation
  updates only temporary component state. Leaving and reopening the screen
  resets the simulated entry. No reminder API, persistent storage, or
  notification scheduling/permission API is used by this preview.

## Verification

### User-reported manual testing

- Web: passed, 8/8 test cases.
- Physical iPhone with Expo Go: passed, 7/7 test cases.
- Android: not performed.

### Automated checks

- Browser-driven web flow: entry, default form, time adjustment, cancel/back,
  confirmation, return to Home, and reopening/reset were exercised. The
  reminder interactions produced no reminder-specific backend requests or
  notification operations.
- `.\node_modules\.bin\tsc.cmd --noEmit` — passed.
- `npm.cmd run lint` — passed.
- `node --experimental-strip-types --test tests/reminderPreview.test.mjs` — passed
  (2 tests).
- `npm.cmd run test:medication-details` — passed (10 tests).
- `npm.cmd run test:health-profile` — passed (8 tests).
- `npm.cmd run test:medication-api` — passed (12 tests).
- `npm.cmd run test:authentication` — passed (24 tests).
- `npm.cmd run test:professional-preview` — passed (10 tests).
- Changed-file Prettier check — passed.
- `npm.cmd run format:check` — fails on 62 repository files outside this change.
- `git diff --check` — passed.
