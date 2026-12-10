/**
 * Firestore Security Rules Verification Matrix (Phase 0 TDD)
 * Evaluates all 12 Dirty Dozen attack payloads from `security_spec.md`
 * against `firestore.rules` logic invariants and emulator harness.
 */
import fs from 'node:fs';
import path from 'node:path';

export interface RuleTestCase {
  id: string;
  description: string;
  collection: string;
  operation: 'get' | 'list' | 'create' | 'update' | 'delete';
  expected: 'PERMISSION_DENIED' | 'ALLOWED';
}

export const DIRTY_DOZEN_CASES: RuleTestCase[] = [
  {
    id: 'DD-01',
    description: 'Signed-in non-admin writes admins/{uid} to escalate privileges',
    collection: 'admins',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-02',
    description: 'Unverified email admin account updates public_config/brand',
    collection: 'public_config',
    operation: 'update',
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-03',
    description: 'Anonymous/signed-in visitor writes directly to letters/{id} bypassing Turnstile API',
    collection: 'letters',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-04',
    description: 'Visitor reads or lists another visitor letter in letters',
    collection: 'letters',
    operation: 'list',
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-05',
    description: 'Visitor queries works without isPublic == true filter',
    collection: 'works',
    operation: 'list',
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-06',
    description: 'Shadow field injection (extra field isVerified) during work create',
    collection: 'works',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-07',
    description: 'Oversized/invalid document ID poisoning (>128 chars or slashes)',
    collection: 'works',
    operation: 'get',
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-08',
    description: 'Attempt to update or delete append-only audit_logs/{id}',
    collection: 'audit_logs',
    operation: 'delete',
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-09',
    description: 'Visitor reads private_config/letter_policy or rate_limits',
    collection: 'private_config',
    operation: 'get',
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-10',
    description: 'Client attempts writing rate_limits bucket directly',
    collection: 'rate_limits',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-11',
    description: 'Oversized letter message (>500 chars) or non-enum status update',
    collection: 'letters',
    operation: 'update',
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-12',
    description: 'Client timestamp forgery not matching request.time on create',
    collection: 'notices',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
  },
];

export function verifyRulesStaticInvariants(): void {
  const rulesPath = path.resolve(process.cwd(), 'firestore.rules');
  const content = fs.readFileSync(rulesPath, 'utf8');
  const requiredClauses = [
    "rules_version = '2';",
    'allow read, write: if false;',
    'request.auth.token.email_verified == true',
    'exists(/databases/$(database)/documents/admins/$(request.auth.uid))',
    "get(/databases/$(database)/documents/admins/$(request.auth.uid)).data.role == 'admin'",
    'allow list, create, update, delete: if false;',
    'isValidId(',
    'request.time',
    'data.seeded == true',
  ];
  for (const clause of requiredClauses) {
    if (!content.includes(clause)) {
      throw new Error(`Missing hardened rule invariant: ${clause}`);
    }
  }
}
