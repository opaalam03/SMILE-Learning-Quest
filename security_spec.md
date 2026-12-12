# Security Specification — SMILE LEARNING QUEST (QRIS Top-Up & Level 4–10 Activation)

## Data Model & Ownership
- `/qris_settings/{settingId}`: Single config (`main`). Signed-in users may read (`get`, `list`) QRIS payment info. Only verified Admins (`opa.alam03@gmail.com` or `admins/{uid}`) may create, update, or delete.
- `/topup_codes/{codeId}`: Single-use activation codes (`SML-XXXX-XXXX-XXXX`).
  - Only Admins may `list`, `create`, or `delete` codes.
  - Verified signed-in users may `get` a specific code by exact ID and atomically redeem (`update`) it once when `resource.data.status in ['unused', 'assigned']` -> `status == 'active'`, binding `redeemedByUid == request.auth.uid` and `updatedAt == request.time`.
- `/topup_reports/{reportId}`: Player transfer confirmation reports.
  - Verified signed-in users may `create` their own report (`uid == request.auth.uid`, `status == 'pending'`, `assignedCode == ''`, `waSent == false`) and `read` (`get`/`list`) only documents where `resource.data.uid == request.auth.uid`.
  - Only Admins may `read` all reports, `update` (approve, assign code, mark WA sent, reject), or `delete` reports.
- `/user_unlocks/{userId}`: Permanent Level 4–10 unlock records keyed by `userId`.
  - Owner (`request.auth.uid == userId`) or Admin may `read`.
  - Owner may `create`/`update` ONLY in an atomic batch/transaction alongside redeeming a valid `topup_codes/{activatedCode}` document (`getAfter` verifies `status == 'active'` and `redeemedByUid == request.auth.uid`).
  - Admin may `create`/`update`/`delete`.
- `/admins/{adminUid}`: Admin allowlist documents. Only existing Admins may read/write; `isOwner(adminUid)` may read own doc.

## Eight-Pillar Invariants
1. Default-deny catch-all (`match /{document=**} { allow read, write: if false; }`).
2. Strict `request.auth != null` on every path; `email_verified == true` for all user-facing writes and Admin checks.
3. No client-supplied `isAdmin` or `status == 'active'` escalation on create.
4. `allow list` on `topup_reports` checks `isAdmin() || (isSignedIn() && resource.data.uid == request.auth.uid)`; `allow list` on `topup_codes` restricted to `isAdmin()`.
5. Atomic single-use code redemption verified with `getAfter()` on `user_unlocks`.
6. Strict field allow-lists (`hasAll`, `hasOnly`, `affectedKeys().hasOnly`) and bounded sizes (QRIS image <= 350000 chars).
7. Server-verified `request.time` timestamps.

## Dirty Dozen Verification Cases
1. Unauthenticated read of `qris_settings/main` -> DENY.
2. Unauthenticated write to `topup_reports` -> DENY.
3. Non-admin `list` on `topup_codes` -> DENY.
4. Player creating `topup_reports` with `status: 'active'` or `uid != request.auth.uid` -> DENY.
5. Player updating `topup_codes` when `resource.data.status == 'active'` -> DENY.
6. Player updating `topup_codes` to change `nominal` or `code` -> DENY.
7. Player creating `user_unlocks/{uid}` without redeeming a matching code via `getAfter` -> DENY.
8. Non-admin updating `qris_settings/main` -> DENY.
9. Oversized `qrisImageDataUrl` (> 350000 chars) -> DENY.
10. Unverified email trying to redeem code -> DENY.
11. Player listing another player's `topup_reports` -> DENY.
12. Non-admin adding themselves to `admins/{uid}` -> DENY.
