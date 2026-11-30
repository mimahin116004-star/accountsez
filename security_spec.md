# Accounts EZ — Cloud Firestore Security Specification

## 1. Data Invariants
1. A user document at `/users/{userId}` can ONLY be read, created, or updated by the authenticated Firebase user whose `request.auth.uid == userId`.
2. Listing `/users` is forbidden to prevent any user enumeration or PII exposure.
3. A business workspace at `/users/{userId}/businesses/{businessId}` can ONLY exist under an existing parent `/users/{userId}` owned by `request.auth.uid`.
4. All document IDs (`userId`, `businessId`, `activeBusinessId`) must match `^[a-zA-Z0-9_\-]+$` and be at most 128 characters.
5. `uid`, `businessId`, and `createdAt` are immutable after creation; `createdAt` and `updatedAt` must equal `request.time`.
6. No unvalidated shadow keys or oversized strings/arrays are permitted on any write.

## 2. Adversarial Payloads ("Dirty Dozen")
1. **Unauthenticated read on `/users/u1`** (`request.auth == null`) -> `PERMISSION_DENIED`.
2. **Cross-user read on `/users/u2` while signed in as `u1`** -> `PERMISSION_DENIED`.
3. **Collection-wide list on `/users` while signed in as `u1`** -> `PERMISSION_DENIED`.
4. **Cross-user list on `/users/u2/businesses` while signed in as `u1`** -> `PERMISSION_DENIED`.
5. **Cross-user write on `/users/u2/businesses/biz_1` while signed in as `u1`** -> `PERMISSION_DENIED`.
6. **Identity spoofing on create (`/users/u1` with `uid: "u2"` while signed in as `u1`)** -> `PERMISSION_DENIED`.
7. **Shadow/ghost field injection (`isAdmin: true`) on `/users/u1` or `businesses/biz_1`** -> `PERMISSION_DENIED`.
8. **Invalid path ID (`users/u1/businesses/bad.id/..` or >128 chars)** -> `PERMISSION_DENIED`.
9. **Missing parent `/users/u1` when creating `/users/u1/businesses/biz_1`** -> `PERMISSION_DENIED`.
10. **Forged client timestamp (`createdAt: Timestamp(2020-01-01)`) instead of `request.time`** -> `PERMISSION_DENIED`.
11. **Mutating immutable `uid` or `businessId` or `createdAt` on update** -> `PERMISSION_DENIED`.
12. **Type/enum poisoning (`theme: "neon"` or `fullName` > 120 chars or `ledger` not a map)** -> `PERMISSION_DENIED`.
