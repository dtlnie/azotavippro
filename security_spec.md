# Security Specification — AzotaVipPro

## Data Invariants
1. Only authenticated verified admins (`baolamhh66@gmail.com` with `email_verified == true` OR a UID present in `/admins/{uid}`) may create, edit, publish, unpublish, or delete exams, manage additional admins, inspect all student attempts, or read/reply/delete student feedback letters.
2. Unauthenticated users (students) may read only exams where `isPublished == true`. Draft exams (`isPublished == false`) are strictly admin-only.
3. Students may create an attempt record only for an existing published exam with strict field keys, bounded strings/numbers, and server timestamp (`request.time`). Attempts are immutable to students and unreadable by other students (privacy protection).
4. Students may create a feedback letter only with `status == 'unread'`, `adminReply == ''`, bounded message length (3–1500 chars), and server timestamps (`request.time`). Feedback letters cannot be read, altered, or deleted by non-admins.
5. Every document ID must satisfy `^[a-zA-Z0-9_\-]+$` and length `<= 128`.

## Dirty Dozen Attack Payloads (Expected: PERMISSION_DENIED)
1. **Unauthenticated exam creation** (`POST /exams/hack_1` with valid schema): denied by `isAdmin()`.
2. **Non-admin Google user exam update** (different email, valid schema): denied by `isAdmin()`.
3. **Spoofed admin email with `email_verified: false`**: denied by `request.auth.token.email_verified == true`.
4. **Student self-promotion** (`POST /admins/{uid}` as non-admin): denied by `isAdmin()`.
5. **Student reading unpublished draft exam** (`GET /exams/draft_1` where `isPublished == false`): denied.
6. **Student scraping all student attempts** (`LIST /attempts`): denied by `isAdmin()`.
7. **Student reading another student's feedback letter** (`GET /feedbacks/fb_1`): denied by `isAdmin()`.
8. **Shadow ghost field on feedback** (`POST /feedbacks/fb_2` with extra field `isAdmin: true`): denied by `hasOnly`.
9. **Feedback status spoofing on create** (`POST /feedbacks/fb_3` with `status: 'resolved'`): denied by `incoming().status == 'unread'`.
10. **Forged client timestamp on attempt** (`POST /attempts/att_1` with `createdAt: '2020-01-01'`): denied by `incoming().createdAt == request.time`.
11. **Orphan attempt for non-existent exam** (`POST /attempts/att_2` with `examId: 'does_not_exist'`): denied by `exists(...)`.
12. **Poisoned oversized document ID / message** (`POST /feedbacks/` with 200-char ID or 5000-char message): denied by `isValidId` and `message.size() <= 1500`.
