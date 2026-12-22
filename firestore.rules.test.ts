/**
 * Firestore Security Rules Verification Suite (Phase 0 + P3-2)
 * Evaluates all 12 Dirty Dozen attack payloads from `security_spec.md`
 * plus full Admin/Visitor CRUD, schema boundaries, and privacy isolation
 * against the real Firebase Firestore Emulator.
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  assertFails,
  assertSucceeds,
  initializeTestEnvironment,
  type RulesTestEnvironment,
} from '@firebase/rules-unit-testing';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
} from 'firebase/firestore';
import {
  normalizeGuestScene,
  normalizeGuestTimeSlot,
  sanitizeCafeGuests,
} from './src/utils/cafeGuests';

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
    description: 'Visitor reads private_config/letter_policy, catalog_meta, pixel_collection, or rate_limits',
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
    'match /pixel_collection/{assetId}',
    'match /cafe_decor/{decorId}',
    'match /cafe_guests/{guestId}',
    "docId == 'catalog_meta'",
    "data.timeSlot in ['all', 'morning', 'day', 'evening', 'night']",
    'data.defaultY is number && data.defaultY >= 35 && data.defaultY <= 95',
    'data.dialogues is list && data.dialogues.size() <= 20',
  ];
  for (const clause of requiredClauses) {
    if (!content.includes(clause)) {
      throw new Error(`Missing hardened rule invariant: ${clause}`);
    }
  }
}

function makeValidWork(id: string, isPublic = true) {
  return {
    id,
    code: 'UM-01',
    title: 'Midnight Espresso',
    koreanTitle: '미드나잇 에스프레소',
    subtitle: 'noir blend',
    category: 'signature',
    genre: '느와르',
    format: '캐릭터 챗',
    roastLevel: 'Lv.5 Dark',
    tastingNotes: ['다크초콜릿', '스모키'],
    releasedAt: '2026-01-01',
    isPublic,
    sortOrder: 1,
    coverAssetKey: 'cover_01',
    summary: '어두운 밤의 카페 이야기',
    pairingDrink: '에스프레소',
    platformLabel: 'Crack',
    externalUrl: 'https://example.com/work',
    flavor: {
      sweetness: 2,
      tension: 5,
      darkness: 5,
      immersion: 4,
    },
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
}

function makeValidPixel(id: string, overrides: Record<string, unknown> = {}) {
  return {
    id,
    name: '검은 전서조',
    imageUrl: 'https://cdn.example.com/pixel/pigeon.png',
    category: 'pigeon',
    workId: 'work_01',
    characterName: '블랙버드',
    description: '창가에 앉은 전서조',
    adminMemo: '밤 시간대 전용',
    isActive: true,
    sortOrder: 1,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
    ...overrides,
  };
}

function makeValidDecor(id: string, overrides: Record<string, unknown> = {}) {
  return {
    id,
    collectionItemId: 'px_pigeon',
    name: '네온 간판',
    imageUrl: '/pixel/neon-sign.gif',
    scene: 'interior',
    x: 42,
    y: 68,
    scale: 1.25,
    flipX: false,
    layerOrder: 12,
    timeSlot: 'evening',
    season: 'autumn',
    isVisible: true,
    sortOrder: 1,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
    ...overrides,
  };
}

function makeValidGuest(id: string, overrides: Record<string, unknown> = {}) {
  return {
    id,
    name: '단골 손님 루시안',
    workId: 'work_01',
    imageUrl: 'https://cdn.example.com/guests/lucian.webp',
    scale: 1.0,
    flipX: false,
    layerOrder: 10,
    defaultX: 25,
    defaultY: 78,
    isVisible: true,
    timeSlot: 'evening',
    isRandomSpawn: false,
    spawnProbability: 100,
    movementEnabled: true,
    moveRange: 12,
    dialogueEnabled: true,
    dialogues: ['오늘 밤은 꽤 조용하군요.', '에스프레소 한 잔 부탁합니다.'],
    sortOrder: 1,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
    ...overrides,
  };
}

async function runTest(name: string, fn: () => Promise<void>, passed: string[]) {
  await fn();
  passed.push(name);
  console.log(`  [PASS] ${name}`);
}

export async function runFirestoreEmulatorSuite(): Promise<void> {
  verifyRulesStaticInvariants();
  console.log('Static rules invariants verified.');

  const rules = fs.readFileSync(path.resolve(process.cwd(), 'firestore.rules'), 'utf8');
  const testEnv: RulesTestEnvironment = await initializeTestEnvironment({
    projectId: 'demo-unmind-coffee',
    firestore: {
      rules,
      host: '127.0.0.1',
      port: 8080,
    },
  });

  const passed: string[] = [];

  try {
    // Seed baseline data using admin bypass
    const seedBaseline = async () => {
      await testEnv.clearFirestore();
      await testEnv.withSecurityRulesDisabled(async (ctx) => {
        const db = ctx.firestore();
        await setDoc(doc(db, 'admins', 'admin_uid'), {
          role: 'admin',
          label: 'Owner',
          createdAt: Timestamp.now(),
        });
        await setDoc(doc(db, 'admins', 'viewer_uid'), {
          role: 'viewer',
          label: 'NotAdmin',
          createdAt: Timestamp.now(),
        });
        await setDoc(doc(db, 'admins', 'unverified_uid'), {
          role: 'admin',
          label: 'Unverified',
          createdAt: Timestamp.now(),
        });
        await setDoc(doc(db, 'public_config', 'brand'), {
          configType: 'brand',
          payload: {brandName: 'UNMIND COFFEE'},
          updatedBy: 'admin_uid',
          updatedAt: Timestamp.now(),
        });
        await setDoc(doc(db, 'works', 'pub_work'), {
          ...makeValidWork('pub_work', true),
          createdAt: Timestamp.now(),
          updatedAt: Timestamp.now(),
        });
        await setDoc(doc(db, 'works', 'draft_work'), {
          ...makeValidWork('draft_work', false),
          createdAt: Timestamp.now(),
          updatedAt: Timestamp.now(),
        });
        await setDoc(doc(db, 'letters', 'msg_1'), {
          id: 'msg_1',
          nickname: '익명',
          topic: '응원',
          message: '카페 분위기 좋아요',
          status: 'unread',
          isStarred: false,
          source: 'server-api',
          createdAt: Timestamp.now(),
          updatedAt: Timestamp.now(),
        });
        await setDoc(doc(db, 'private_config', 'letter_policy'), {
          acceptingLetters: false,
          intervalSeconds: 60,
          dailyPerIpLimit: 3,
          dailyGlobalLimit: 100,
          retentionDays: 14,
          forbiddenNotice: '규정 안내',
          updatedAt: Timestamp.now(),
        });
        await setDoc(doc(db, 'audit_logs', 'log_1'), {
          id: 'log_1',
          actorUid: 'admin_uid',
          action: 'CREATE_WORK',
          targetType: 'works',
          targetTitle: 'pub_work',
          createdAt: Timestamp.now(),
        });
        await setDoc(doc(db, 'rate_limits', 'bucket_1'), {
          dateKey: '2026-12-12',
          count: 1,
          expiresAt: Timestamp.now(),
          updatedAt: Timestamp.now(),
        });
        await setDoc(doc(db, 'meta', 'migration'), {
          seeded: true,
          version: 1,
          seededByUid: 'admin_uid',
          seededAt: Timestamp.now(),
        });
      });
    };

    await seedBaseline();

    const adminDb = testEnv
      .authenticatedContext('admin_uid', {email: 'owner@example.com', email_verified: true})
      .firestore();
    const unverifiedAdminDb = testEnv
      .authenticatedContext('unverified_uid', {email: 'owner@example.com', email_verified: false})
      .firestore();
    const viewerDb = testEnv
      .authenticatedContext('viewer_uid', {email: 'viewer@example.com', email_verified: true})
      .firestore();
    const anonDb = testEnv.unauthenticatedContext().firestore();

    // 1. Dirty Dozen Security Matrix (DD-01 .. DD-12)
    await runTest(
      'DD-01 Self-admin escalation blocked',
      async () => {
        await assertFails(
          setDoc(doc(viewerDb, 'admins', 'viewer_uid'), {
            role: 'admin',
            createdAt: serverTimestamp(),
          })
        );
        await assertFails(
          setDoc(doc(adminDb, 'admins', 'new_admin'), {
            role: 'admin',
            createdAt: serverTimestamp(),
          })
        );
      },
      passed
    );

    await runTest(
      'DD-02 Unverified email & non-admin role cannot write public_config',
      async () => {
        await assertFails(
          updateDoc(doc(unverifiedAdminDb, 'public_config', 'brand'), {
            payload: {brandName: 'HIJACKED'},
            updatedBy: 'unverified_uid',
            updatedAt: serverTimestamp(),
          })
        );
        await assertFails(
          updateDoc(doc(viewerDb, 'public_config', 'brand'), {
            payload: {brandName: 'HIJACKED'},
            updatedBy: 'viewer_uid',
            updatedAt: serverTimestamp(),
          })
        );
      },
      passed
    );

    await runTest(
      'DD-03 Direct client letter injection blocked',
      async () => {
        await assertFails(
          setDoc(doc(anonDb, 'letters', 'evil_1'), {
            id: 'evil_1',
            nickname: 'attacker',
            topic: 'spam',
            message: 'bypass turnstile',
            status: 'unread',
            isStarred: false,
            source: 'server-api',
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          })
        );
      },
      passed
    );

    await runTest(
      'DD-04 Visitor cannot read or list letters',
      async () => {
        await assertFails(getDoc(doc(anonDb, 'letters', 'msg_1')));
        await assertFails(getDocs(collection(anonDb, 'letters')));
        await assertFails(getDocs(collection(viewerDb, 'letters')));
        await assertSucceeds(getDoc(doc(adminDb, 'letters', 'msg_1')));
      },
      passed
    );

    await runTest(
      'DD-05 Visitor unfiltered works list & hidden draft get blocked; filtered list allowed',
      async () => {
        await assertFails(getDocs(collection(anonDb, 'works')));
        await assertFails(getDoc(doc(anonDb, 'works', 'draft_work')));
        await assertSucceeds(getDoc(doc(anonDb, 'works', 'pub_work')));
        const pubSnap = await assertSucceeds(
          getDocs(query(collection(anonDb, 'works'), where('isPublic', '==', true)))
        );
        assert.equal(pubSnap.size, 1);
        assert.equal(pubSnap.docs[0].id, 'pub_work');
      },
      passed
    );

    await runTest(
      'DD-06 Shadow field injection on work blocked',
      async () => {
        await assertFails(
          setDoc(doc(adminDb, 'works', 'shadow_work'), {
            ...makeValidWork('shadow_work', true),
            isVerified: true,
          })
        );
      },
      passed
    );

    await runTest(
      'DD-07 Oversized or invalid document ID rejected',
      async () => {
        await assertFails(getDoc(doc(anonDb, 'works', 'a'.repeat(130))));
        await assertFails(getDoc(doc(anonDb, 'works', 'bad.id$char')));
      },
      passed
    );

    await runTest(
      'DD-08 Append-only audit_logs cannot be updated or deleted even by admin',
      async () => {
        await assertFails(deleteDoc(doc(adminDb, 'audit_logs', 'log_1')));
        await assertFails(updateDoc(doc(adminDb, 'audit_logs', 'log_1'), {action: 'TAMPER'}));
      },
      passed
    );

    await runTest(
      'DD-09 Visitor blocked from private_config, rate_limits, and pixel_collection',
      async () => {
        await assertFails(getDoc(doc(anonDb, 'private_config', 'letter_policy')));
        await assertFails(getDoc(doc(anonDb, 'private_config', 'catalog_meta')));
        await assertFails(getDocs(collection(anonDb, 'private_config')));
        await assertFails(getDoc(doc(anonDb, 'rate_limits', 'bucket_1')));
        await assertFails(getDocs(collection(anonDb, 'pixel_collection')));
      },
      passed
    );

    await runTest(
      'DD-10 Client writes to rate_limits blocked',
      async () => {
        await assertFails(
          setDoc(doc(anonDb, 'rate_limits', 'b2'), {
            dateKey: '2026-12-12',
            count: 0,
            expiresAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          })
        );
        await assertFails(
          setDoc(doc(adminDb, 'rate_limits', 'b2'), {
            dateKey: '2026-12-12',
            count: 0,
            expiresAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          })
        );
      },
      passed
    );

    await runTest(
      'DD-11 Oversized letter message and invalid status blocked',
      async () => {
        await assertFails(
          updateDoc(doc(adminDb, 'letters', 'msg_1'), {
            message: 'x'.repeat(501),
            updatedAt: serverTimestamp(),
          })
        );
        await assertFails(
          updateDoc(doc(adminDb, 'letters', 'msg_1'), {
            status: 'invalid_status',
            updatedAt: serverTimestamp(),
          })
        );
      },
      passed
    );

    await runTest(
      'DD-12 Client backdated timestamp forgery & migration seeded reset blocked',
      async () => {
        await assertFails(
          setDoc(doc(adminDb, 'notices', 'forged_1'), {
            id: 'forged_1',
            pinCode: 'PIN',
            category: 'NOTICE',
            title: 'Notice',
            publishedAt: '2026-12-12',
            isPinned: false,
            isPublic: true,
            sortOrder: 1,
            content: 'hello',
            createdAt: Timestamp.fromMillis(1000),
            updatedAt: serverTimestamp(),
          })
        );
        await assertFails(
          updateDoc(doc(adminDb, 'meta', 'migration'), {
            seeded: false,
            version: 2,
            seededByUid: 'admin_uid',
            seededAt: serverTimestamp(),
          })
        );
      },
      passed
    );

    // 2. public_config/site_settings + private_config/catalog_meta & letter_policy rules
    await runTest(
      'public_config/site_settings & private_config/catalog_meta admin create/update/get & visitor isolation',
      async () => {
        await assertSucceeds(
          setDoc(doc(adminDb, 'public_config', 'site_settings'), {
            configType: 'site_settings',
            payload: {
              menuSortMode: 'manual',
              guestDragEnabled: true,
              cafeGuestsMigrated: true,
              cafeGuests: [],
            },
            updatedBy: 'admin_uid',
            updatedAt: serverTimestamp(),
          })
        );
        await assertSucceeds(
          updateDoc(doc(adminDb, 'public_config', 'site_settings'), {
            payload: {
              menuSortMode: 'latest',
              guestDragEnabled: true,
              cafeGuestsMigrated: true,
              cafeGuests: [],
            },
            updatedBy: 'admin_uid',
            updatedAt: serverTimestamp(),
          })
        );
        await assertFails(
          setDoc(doc(viewerDb, 'public_config', 'site_settings'), {
            configType: 'site_settings',
            payload: {},
            updatedBy: 'viewer_uid',
            updatedAt: serverTimestamp(),
          })
        );
        await assertFails(
          updateDoc(doc(anonDb, 'public_config', 'site_settings'), {
            payload: {},
            updatedAt: serverTimestamp(),
          })
        );

        await assertSucceeds(
          setDoc(doc(adminDb, 'private_config', 'catalog_meta'), {
            configType: 'catalog_meta',
            payload: {
              workMetaMap: {draft_work: {pairingDrinkName: '비밀 메뉴'}},
              pairingMenuCatalog: [{id: 'p1', isPublic: false}],
              seriesCatalog: [{id: 's1', isPublic: false}],
              cafeGuestsMigrated: true,
            },
            updatedBy: 'admin_uid',
            updatedAt: serverTimestamp(),
          })
        );
        await assertSucceeds(getDoc(doc(adminDb, 'private_config', 'catalog_meta')));
        await assertSucceeds(
          updateDoc(doc(adminDb, 'private_config', 'catalog_meta'), {
            payload: {cafeGuestsMigrated: true},
            updatedBy: 'admin_uid',
            updatedAt: serverTimestamp(),
          })
        );
        // Visitor blocked
        await assertFails(getDoc(doc(anonDb, 'private_config', 'catalog_meta')));
        await assertFails(getDoc(doc(viewerDb, 'private_config', 'catalog_meta')));
        // Delete blocked even for admin
        await assertFails(deleteDoc(doc(adminDb, 'private_config', 'catalog_meta')));
        // Unknown docId blocked
        await assertFails(
          setDoc(doc(adminDb, 'private_config', 'arbitrary_doc'), {
            configType: 'catalog_meta',
            payload: {},
            updatedAt: serverTimestamp(),
          })
        );
        // Existing letter_policy still works for admin
        await assertSucceeds(
          updateDoc(doc(adminDb, 'private_config', 'letter_policy'), {
            acceptingLetters: true,
            intervalSeconds: 30,
            dailyPerIpLimit: 3,
            dailyGlobalLimit: 100,
            retentionDays: 14,
            forbiddenNotice: '업데이트된 공지',
            updatedAt: serverTimestamp(),
          })
        );
      },
      passed
    );

    // 3. pixel_collection rules
    await runTest(
      'pixel_collection admin CRUD, createdAt immutability, Base64 block, & visitor zero-read',
      async () => {
        const pxRef = doc(adminDb, 'pixel_collection', 'px_pigeon');
        await assertSucceeds(setDoc(pxRef, makeValidPixel('px_pigeon')));
        const createdSnap = await assertSucceeds(getDoc(pxRef));

        await assertSucceeds(
          updateDoc(pxRef, {
            name: '수정된 전서조',
            updatedAt: serverTimestamp(),
          })
        );

        // createdAt forgery on update rejected
        await assertFails(
          updateDoc(pxRef, {
            name: '조작 시도',
            createdAt: Timestamp.fromMillis(12345),
            updatedAt: serverTimestamp(),
          })
        );
        assert.equal(createdSnap.exists(), true);

        // Base64 & blob URL rejected
        await assertFails(
          setDoc(
            doc(adminDb, 'pixel_collection', 'px_base64'),
            makeValidPixel('px_base64', {imageUrl: 'data:image/png;base64,AAA='})
          )
        );
        await assertFails(
          setDoc(
            doc(adminDb, 'pixel_collection', 'px_blob'),
            makeValidPixel('px_blob', {imageUrl: 'blob:https://unmind.pages.dev/123'})
          )
        );
        // Protocol-relative // URL rejected
        await assertFails(
          setDoc(
            doc(adminDb, 'pixel_collection', 'px_rel'),
            makeValidPixel('px_rel', {imageUrl: '//evil.example/img.png'})
          )
        );

        // Visitor get/list/write all rejected
        await assertFails(getDoc(doc(anonDb, 'pixel_collection', 'px_pigeon')));
        await assertFails(getDocs(collection(anonDb, 'pixel_collection')));
        await assertFails(getDocs(collection(viewerDb, 'pixel_collection')));
        await assertFails(
          setDoc(doc(anonDb, 'pixel_collection', 'px_anon'), makeValidPixel('px_anon'))
        );

        await assertSucceeds(deleteDoc(pxRef));
      },
      passed
    );

    // 4. cafe_decor rules
    await runTest(
      'cafe_decor CRUD, evening/dusk enum, bounds, & isVisible split',
      async () => {
        await assertSucceeds(
          setDoc(doc(adminDb, 'cafe_decor', 'dec_vis'), makeValidDecor('dec_vis', {isVisible: true}))
        );
        await assertSucceeds(
          setDoc(
            doc(adminDb, 'cafe_decor', 'dec_hid'),
            makeValidDecor('dec_hid', {isVisible: false})
          )
        );

        // Reject 'dusk', out-of-bounds y=99, Base64
        await assertFails(
          setDoc(
            doc(adminDb, 'cafe_decor', 'dec_dusk'),
            makeValidDecor('dec_dusk', {timeSlot: 'dusk'})
          )
        );
        await assertFails(
          setDoc(doc(adminDb, 'cafe_decor', 'dec_bad_y'), makeValidDecor('dec_bad_y', {y: 99}))
        );
        await assertFails(
          setDoc(
            doc(adminDb, 'cafe_decor', 'dec_b64'),
            makeValidDecor('dec_b64', {imageUrl: 'data:image/gif;base64,R0lGOD'})
          )
        );

        // Event tag & ISO date window rules (valid, empty strings, invalid format, >40 chars)
        await assertSucceeds(
          setDoc(
            doc(adminDb, 'cafe_decor', 'dec_evt_ok'),
            makeValidDecor('dec_evt_ok', {
              eventTag: 'christmas',
              eventStartDate: '2026-12-01',
              eventEndDate: '2026-12-31',
              isVisible: false,
            })
          )
        );
        await assertSucceeds(
          updateDoc(doc(adminDb, 'cafe_decor', 'dec_evt_ok'), {
            eventTag: '',
            eventStartDate: '',
            eventEndDate: '',
            updatedAt: serverTimestamp(),
          })
        );
        await assertFails(
          setDoc(
            doc(adminDb, 'cafe_decor', 'dec_evt_bad_date'),
            makeValidDecor('dec_evt_bad_date', {eventStartDate: '2026/12/01'})
          )
        );
        await assertFails(
          setDoc(
            doc(adminDb, 'cafe_decor', 'dec_evt_long'),
            makeValidDecor('dec_evt_long', {eventTag: 'x'.repeat(41)})
          )
        );
        await assertSucceeds(deleteDoc(doc(adminDb, 'cafe_decor', 'dec_evt_ok')));

        // Update preserving createdAt succeeds; mutating createdAt fails
        await assertSucceeds(
          updateDoc(doc(adminDb, 'cafe_decor', 'dec_vis'), {
            x: 55,
            y: 98,
            scale: 0.3,
            updatedAt: serverTimestamp(),
          })
        );
        await assertFails(
          updateDoc(doc(adminDb, 'cafe_decor', 'dec_vis'), {
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          })
        );

        // Visitor queries: filtered allowed, hidden get & unfiltered list rejected
        const visSnap = await assertSucceeds(
          getDocs(query(collection(anonDb, 'cafe_decor'), where('isVisible', '==', true)))
        );
        assert.equal(visSnap.size, 1);
        assert.equal(visSnap.docs[0].id, 'dec_vis');
        await assertFails(getDoc(doc(anonDb, 'cafe_decor', 'dec_hid')));
        await assertFails(getDocs(collection(anonDb, 'cafe_decor')));
        await assertFails(deleteDoc(doc(anonDb, 'cafe_decor', 'dec_vis')));

        await assertSucceeds(deleteDoc(doc(adminDb, 'cafe_decor', 'dec_hid')));
      },
      passed
    );

    // 5. cafe_guests rules + evening/dusk + Y [35..95] + 20 dialogues + 180 Korean chars
    await runTest(
      'cafe_guests CRUD, schema boundaries (Y 35..95, evening vs dusk, 20 dialogues, 180 Korean chars)',
      async () => {
        const korean180 = '가'.repeat(180);
        const twentyDialogues = Array.from({length: 20}, () => korean180);

        await assertSucceeds(
          setDoc(
            doc(adminDb, 'cafe_guests', 'g_vis'),
            makeValidGuest('g_vis', {
              defaultX: 5,
              defaultY: 35,
              timeSlot: 'evening',
              moveRange: 35,
              dialogues: twentyDialogues,
              isVisible: true,
            })
          )
        );
        await assertSucceeds(
          setDoc(
            doc(adminDb, 'cafe_guests', 'g_hid'),
            makeValidGuest('g_hid', {
              imageUrl: '',
              defaultY: 95,
              dialogues: [],
              isVisible: false,
            })
          )
        );

        // Reject 'dusk'
        await assertFails(
          setDoc(
            doc(adminDb, 'cafe_guests', 'g_dusk'),
            makeValidGuest('g_dusk', {timeSlot: 'dusk'})
          )
        );
        // Reject Y < 35 and Y > 95
        await assertFails(
          setDoc(doc(adminDb, 'cafe_guests', 'g_y34'), makeValidGuest('g_y34', {defaultY: 34}))
        );
        await assertFails(
          setDoc(doc(adminDb, 'cafe_guests', 'g_y96'), makeValidGuest('g_y96', {defaultY: 96}))
        );
        // Reject moveRange > 35
        await assertFails(
          setDoc(doc(adminDb, 'cafe_guests', 'g_mr36'), makeValidGuest('g_mr36', {moveRange: 36}))
        );
        // Reject 21 dialogues
        await assertFails(
          setDoc(
            doc(adminDb, 'cafe_guests', 'g_d21'),
            makeValidGuest('g_d21', {
              dialogues: Array.from({length: 21}, (_, i) => `line ${i}`),
            })
          )
        );
        // Reject 181-char Korean dialogue at index 0, index 1, and index 19, plus non-string element
        await assertFails(
          setDoc(
            doc(adminDb, 'cafe_guests', 'g_k181'),
            makeValidGuest('g_k181', {dialogues: ['가'.repeat(181)]})
          )
        );
        await assertFails(
          setDoc(
            doc(adminDb, 'cafe_guests', 'g_k181_idx1'),
            makeValidGuest('g_k181_idx1', {dialogues: ['정상 대사', '가'.repeat(181)]})
          )
        );
        await assertFails(
          setDoc(
            doc(adminDb, 'cafe_guests', 'g_k181_idx19'),
            makeValidGuest('g_k181_idx19', {
              dialogues: Array.from({length: 20}, (_, idx) =>
                idx === 19 ? '가'.repeat(181) : `정상 ${idx + 1}`
              ),
            })
          )
        );
        await assertFails(
          setDoc(
            doc(adminDb, 'cafe_guests', 'g_non_str_idx19'),
            makeValidGuest('g_non_str_idx19', {
              dialogues: [...Array.from({length: 19}, (_, idx) => `정상 ${idx + 1}`), 12345],
            })
          )
        );
        // Reject Base64 imageUrl
        await assertFails(
          setDoc(
            doc(adminDb, 'cafe_guests', 'g_b64'),
            makeValidGuest('g_b64', {imageUrl: 'data:image/png;base64,iVBORw0KGgo='})
          )
        );
        // Reject unknown extra field
        await assertFails(
          setDoc(
            doc(adminDb, 'cafe_guests', 'g_extra'),
            makeValidGuest('g_extra', {secretAdminNote: 'leak'})
          )
        );

        // Admin update works & createdAt preserved; mutating createdAt fails
        await assertSucceeds(
          updateDoc(doc(adminDb, 'cafe_guests', 'g_vis'), {
            defaultY: 95,
            dialogues: ['업데이트 대사'],
            updatedAt: serverTimestamp(),
          })
        );
        await assertFails(
          updateDoc(doc(adminDb, 'cafe_guests', 'g_vis'), {
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          })
        );

        // Visitor visibility split
        const visGuests = await assertSucceeds(
          getDocs(query(collection(anonDb, 'cafe_guests'), where('isVisible', '==', true)))
        );
        assert.equal(visGuests.size, 1);
        assert.equal(visGuests.docs[0].id, 'g_vis');
        await assertFails(getDoc(doc(anonDb, 'cafe_guests', 'g_hid')));
        await assertFails(getDocs(collection(anonDb, 'cafe_guests')));
        await assertFails(deleteDoc(doc(anonDb, 'cafe_guests', 'g_vis')));

        await assertSucceeds(deleteDoc(doc(adminDb, 'cafe_guests', 'g_hid')));
      },
      passed
    );

    // 6. Verify client sanitizer aligns 1:1 with Firestore rules before saving
    await runTest(
      'Client normalizer aligns dusk/y/dialogues/Base64 directly with accepted Firestore rules',
      async () => {
        assert.equal(normalizeGuestTimeSlot('dusk'), 'evening');
        assert.equal(normalizeGuestTimeSlot('dawn'), 'morning');
        assert.equal(normalizeGuestScene(undefined), 'interior');
        assert.equal(normalizeGuestScene('exterior'), 'exterior');
        assert.equal(normalizeGuestScene('both'), 'both');
        assert.equal(normalizeGuestScene('rooftop'), 'interior');
        const [normalized] = sanitizeCafeGuests([
          {
            id: 'g_norm',
            name: '정규화 테스트',
            imageUrl: 'https://cdn.example.com/norm.png',
            scene: 'exterior',
            timeSlot: 'dusk' as unknown as 'evening',
            defaultX: 2,
            defaultY: 12,
            moveRange: 80,
            dialogues: Array.from({length: 25}, (_, idx) =>
              idx === 0 ? '가'.repeat(220) : `대사 ${idx}`
            ),
          },
        ]);
        assert.ok(normalized);
        assert.equal(normalized.scene, 'exterior');
        assert.equal(normalized.timeSlot, 'evening');
        assert.equal(normalized.defaultX, 5);
        assert.equal(normalized.defaultY, 35);
        assert.equal(normalized.moveRange, 35);
        assert.equal(normalized.dialogues.length, 20);
        assert.equal(normalized.dialogues[0].length, 180);

        await assertSucceeds(
          setDoc(doc(adminDb, 'cafe_guests', 'g_norm'), {
            ...normalized,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          })
        );
        await assertSucceeds(
          setDoc(doc(adminDb, 'cafe_guests', 'g_both'), {
            ...normalized,
            id: 'g_both',
            scene: 'both',
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          })
        );
        await assertFails(
          setDoc(doc(adminDb, 'cafe_guests', 'g_bad_scene'), {
            ...normalized,
            id: 'g_bad_scene',
            scene: 'rooftop',
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          })
        );
      },
      passed
    );

    console.log(`\nALL ${passed.length} FIRESTORE EMULATOR SECURITY TESTS PASSED.`);
  } finally {
    await testEnv.cleanup();
  }
}

const isCliEntry =
  typeof process !== 'undefined' &&
  Array.isArray(process.argv) &&
  Boolean(process.argv[1]) &&
  path.basename(process.argv[1]) === 'firestore.rules.test.ts';

if (isCliEntry) {
  runFirestoreEmulatorSuite().catch((err) => {
    console.error('FIRESTORE EMULATOR TEST FAILED:', err);
    process.exit(1);
  });
}
