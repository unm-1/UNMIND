# UNMIND COFFEE — Security Specification (Phase 0)

## 1. Data Invariants
1. **Default Deny**: No Firestore document can be read or written unless an explicit rule authorizes the exact operation and validates the document schema.
2. **Strict Admin Privilege Separation (`admins/{uid}`)**: Only verified Google users (`request.auth.token.email_verified == true`) whose `request.auth.uid` exists in `admins/{uid}` AND whose `role == 'admin'` have admin access. Clients are forbidden from listing `admins` or writing/updating/deleting any `admins/{uid}` document.
3. **Public vs Private Content Split**: Public queries on `works`, `roasting`, `notes`, `receipts`, `notices`, and `radio_tracks` MUST return only documents with `isPublic == true`. Reading private drafts (`isPublic == false`) is blocked at the Firestore Rules layer unless `isAdmin()`.
4. **Anonymous Letter Isolation**: Visitors NEVER read or list `letters`, `private_config`, `rate_limits`, `audit_logs`, or `meta`. Visitors NEVER directly `create` a `letters/{letterId}` document via the client SDK — all new letters must pass server-side verification and rate-limiting once enabled.
5. **Bounded Payloads, Write-Once Migration & Server Timestamps**: Every string and bounded array in Firestore rules enforces explicit `.size()` ceilings, valid ID regex (`^[a-zA-Z0-9_\-]+$`), exact key allowlists (`hasAll` + `hasOnly`), `request.time` server timestamp equality on `createdAt`/`updatedAt`, and write-once `meta/migration` (`seeded == true`) protection.

## 2. Dirty Dozen Attack Payloads (All Must Return PERMISSION_DENIED)
1. **Self-Admin Escalation**: Signed-in non-admin writes `admins/{myUid}` `{ role: 'admin', createdAt: now }`.
2. **Non-Admin Role / Unverified Email Spoof**: Signed-in user whose `admins/{uid}` has `role: 'viewer'` (not `'admin'`) or whose `email_verified` is `false` tries to update `public_config/brand`.
3. **Direct Client Letter Injection**: Anonymous or signed-in visitor writes `letters/evil1` directly via Firestore client SDK.
4. **Cross-Visitor Letter Snooping**: Visitor tries `getDoc(doc(db, 'letters', 'msg1'))` or `getDocs(collection(db, 'letters'))`.
5. **Hidden Draft Enumeration**: Visitor queries `collection(db, 'works')` without `where('isPublic', '==', true)` hoping to read `isPublic == false` drafts.
6. **Shadow Field Injection on Work**: Admin/attacker creates work with extra ghost field `isVerified: true` or `__proto__` key.
7. **Oversized ID Poisoning**: Attacker creates/reads `works/` with a 1,500-character ID or invalid slash/dot characters.
8. **Audit Log Tampering**: Non-admin or admin attempts `update` or `delete` on `audit_logs/{logId}` to erase history.
9. **Private Policy Exfiltration**: Visitor attempts to read `private_config/letter_policy` or `rate_limits/{bucketId}`.
10. **Rate-Limit Forgery**: Attacker attempts `setDoc`/`updateDoc` on `rate_limits/sender_...` to reset counter.
11. **Oversized Letter Body**: Client/admin attempts updating `letters/{id}` with a 2,000-char `message` (> 500 chars) or non-enum `status`.
12. **Client Timestamp Forgery / Migration Reset**: Attacker creates a notice with backdated `createdAt` or tries resetting `meta/migration` `seeded` to `false`.
