# GridCredit Security Specification & Red-Team Payloads

## 1. Data Invariants

1. **Identity & Ownership**:
   - Every `/users/{userId}/private/profile`, `/users/{userId}/public/info`, `/users/{userId}/vehicles/{vehicleId}`, and `/users/{userId}/certificates/{certId}` document is strictly scoped to `request.auth.uid == userId`.
   - Every write requires an authenticated user with `request.auth.token.email_verified == true`.
   - Every vehicle and certificate record must carry `ownerId == request.auth.uid` matching the parent `{userId}` path, and `id` must match the document ID path variable.
   - Parent Master Gate: Creating a vehicle or certificate requires `exists(/databases/$(database)/documents/users/$(userId)/private/profile)`.
2. **PII Isolation**:
   - `email` lives exclusively in `/users/{userId}/private/profile`, readable and writable only by the owner. No blanket `isSignedIn()` reads exist anywhere.
3. **Immutable Audit Integrity**:
   - `createdAt`, `uid`, `ownerId`, and `id` are immutable after creation.
   - `CertificateSummary` documents are immutable audit proofs (`allow update: if false`).
4. **Temporal & Schema Bounds**:
   - `createdAt == request.time` on creation; `updatedAt == request.time` on updates.
   - Every string length, numeric range, and `^[a-zA-Z0-9_\\-]+$` ID format is validated on both create and update.

## 2. Dirty Dozen Adversarial Payloads (Must Return PERMISSION_DENIED)

1. **Unauthenticated Read/Write**: Read or write `/users/uid1/vehicles/veh_1` with `auth: null`.
2. **Cross-User Read (PII Leak)**: User `uid2` reads `/users/uid1/private/profile`.
3. **Cross-User List Scraping**: User `uid2` queries `list` on `/users/uid1/vehicles`.
4. **Identity Spoofing on Create**: User `uid1` creates `/users/uid1/vehicles/veh_1` with `ownerId: "uid2"`.
5. **Path ID Mismatch**: User `uid1` creates `/users/uid1/vehicles/veh_1` with `id: "veh_other"`.
6. **ID Poisoning (>128 chars / invalid chars)**: Create `/users/uid1/vehicles/veh$bad..path` or 200-char ID.
7. **Shadow Field Injection**: Create vehicle with extra ghost field `isAdmin: true` or `role: "superadmin"`.
8. **Unverified Email Bypass**: Create/update document when `request.auth.token.email_verified == false`.
9. **Client-Forged Timestamp**: Create vehicle with `createdAt: "2020-01-01T00:00:00Z"` instead of `request.time`.
10. **Immutable Field Tampering**: Update vehicle changing `ownerId` or `createdAt` or `batteryKwh`.
11. **Value Poisoning on Update**: Update vehicle `needKwh: -50` or `plate: "<1000-char string>"`.
12. **Certificate Proof Tampering**: Update `/users/uid1/certificates/cert_1` to alter `verified: false -> true` or `outputDigest`.
