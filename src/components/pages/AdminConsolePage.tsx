import React, {useCallback, useEffect, useMemo, useRef, useState} from 'react';
import {CAFE_ASSETS} from '../../data/assets';
import {
  AlertCircle,
  ArrowLeft,
  BarChart3,
  BookOpen,
  CheckCircle2,
  Copy,
  Database,
  Eye,
  FileJson,
  FolderOpen,
  Image as ImageIcon,
  Inbox,
  LayoutDashboard,
  Lock,
  LogOut,
  Megaphone,
  Menu,
  Music,
  NotebookPen,
  PanelLeftClose,
  PanelLeftOpen,
  RefreshCw,
  Settings,
  ShieldAlert,
  Sparkles,
  Users,
  X,
} from 'lucide-react';
import {
  signInAdminWithGoogle,
  signOutAdmin,
  subscribeAdminSession,
  verifyAdminUidRecord,
  type AdminAuthSession,
} from '../../services/authService';
import {firestoreService} from '../../services/firestoreService';
import {
  fetchAdminPostViews,
  getViewCount,
  POST_VIEW_TYPE_LABELS,
  type PostViewType,
} from '../../services/viewCountService';
import type {
  AdminLetterItem,
  AssetSlot,
  AuditLogEntry,
  BaristaNote,
  CafeDecorPlacement,
  CafeEnvironmentConfig,
  DbConnectionState,
  LegacySecuritySyncStatus,
  LetterPolicyConfig,
  NoticeItem,
  PixelCollectionItem,
  RadioTrack,
  ReceiptEntry,
  RoastingProject,
  ScrapbookCategoryItem,
  ScrapbookImportDraft,
  ScrapbookPost,
  SiteBrandConfig,
  SiteSettingsConfig,
  WorkItem,
} from '../../types/cafe';
import {AdminNoticesSection, AdminWorksSection} from '../admin/AdminContentSections';
import {
  formatKoreanDateTime,
  formatSafeErrorMessage,
  type AdminToast,
  type ConfirmDialogState,
  type ToastKind,
} from '../admin/AdminHelpers';
import {AdminInboxSection} from '../admin/AdminInboxSection';
import {
  AdminAssetsSection,
  AdminBackupSection,
  AdminRadioSection,
  AdminSettingsSection,
} from '../admin/AdminMediaAndConfigSections';
import {AdminGuestsSection} from '../admin/AdminGuestsSection';
import {AdminPixelCollectionSection} from '../admin/AdminPixelCollectionSection';
import {AdminScrapbookSection} from '../admin/AdminScrapbookSection';
import {AdminUploadsSection} from '../admin/AdminUploadsSection';
import {MediaUsageProvider} from '../admin/MediaUsageContext';
import {buildMediaUsageMap} from '../../utils/mediaUsage';
import {PixelStaffDoor} from '../pixel/PixelSprites';

type ConsoleTab =
  | 'dashboard'
  | 'works'
  | 'guests'
  | 'pixelCollection'
  | 'notices'
  | 'scrapbook'
  | 'letters'
  | 'radio'
  | 'assets'
  | 'settings'
  | 'backup';

interface AdminConsolePageProps {
  onBackToHome: () => void;
  onPublicDataUpdated: () => Promise<void>;
}

interface AdminBundleState {
  brand: SiteBrandConfig;
  environment: CafeEnvironmentConfig;
  siteSettings: SiteSettingsConfig;
  assetOverrides: Record<string, string>;
  letterPolicy: LetterPolicyConfig;
  works: WorkItem[];
  roasting: RoastingProject[];
  notes: BaristaNote[];
  receipts: ReceiptEntry[];
  notices: NoticeItem[];
  radioTracks: RadioTrack[];
  pixelCollection: PixelCollectionItem[];
  cafeDecor: CafeDecorPlacement[];
  scrapbookCategories: ScrapbookCategoryItem[];
  scrapbookPosts: ScrapbookPost[];
  rulesStatus: {
    pixelCollectionReady: boolean;
    cafeDecorReady: boolean;
    cafeGuestsReady: boolean;
    scrapbookReady: boolean;
  };
  legacySecuritySync: LegacySecuritySyncStatus;
  auditLogs: AuditLogEntry[];
  unreadLettersCount: number;
  recentLetters: AdminLetterItem[];
  seeded: boolean;
}

export const AdminConsolePage: React.FC<AdminConsolePageProps> = ({
  onBackToHome,
  onPublicDataUpdated,
}) => {
  const [session, setSession] = useState<AdminAuthSession>({
    authReady: false,
    user: null,
    isAdmin: false,
    checkingAdmin: false,
  });
  const [authBusy, setAuthBusy] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [uidCopied, setUidCopied] = useState(false);

  const [activeTab, setActiveTab] = useState<ConsoleTab>('dashboard');
  const [assetsSubTab, setAssetsSubTab] = useState<'registry' | 'uploads'>('registry');
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [isDirty, setIsDirty] = useState(false);
  const [pendingScrapbookImport, setPendingScrapbookImport] =
    useState<ScrapbookImportDraft | null>(null);

  const [bundle, setBundle] = useState<AdminBundleState | null>(null);
  const [connState, setConnState] = useState<DbConnectionState | null>(null);
  const [postViews, setPostViews] = useState<Record<string, number>>({});
  const [viewFilterType, setViewFilterType] = useState<'all' | PostViewType>('all');
  const [loadingData, setLoadingData] = useState(false);
  const [migrating, setMigrating] = useState(false);
  const [syncingPrivacySplit, setSyncingPrivacySplit] = useState(false);

  const [toasts, setToasts] = useState<AdminToast[]>([]);
  const [confirmDialog, setConfirmDialog] = useState<ConfirmDialogState | null>(null);
  const toastIdRef = useRef(1);

  const pushToast = useCallback((kind: ToastKind, text: string) => {
    const id = toastIdRef.current++;
    setToasts((prev) => [...prev, {id, kind, text}]);
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 4200);
  }, []);

  useEffect(() => {
    return subscribeAdminSession((next) => {
      setSession(next);
    });
  }, []);

  useEffect(() => {
    if (!isDirty) return;
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => window.removeEventListener('beforeunload', onBeforeUnload);
  }, [isDirty]);

  const loadWorkspace = useCallback(async () => {
    setLoadingData(true);
    try {
      const [data, conn, views] = await Promise.all([
        firestoreService.loadAdminBundle(),
        firestoreService.checkConnection(),
        fetchAdminPostViews(),
      ]);
      setBundle(data);
      setConnState(conn);
      setPostViews(views);
    } catch (err) {
      pushToast(
        'error',
        `관리자 데이터를 불러오지 못했습니다: ${formatSafeErrorMessage(err)}`
      );
    } finally {
      setLoadingData(false);
    }
  }, [pushToast]);

  useEffect(() => {
    if (session.isAdmin) {
      void loadWorkspace();
    } else {
      setBundle(null);
      setPostViews({});
    }
  }, [session.isAdmin, loadWorkspace]);

  const refreshAllAndPublic = useCallback(async () => {
    await loadWorkspace();
    await onPublicDataUpdated();
  }, [loadWorkspace, onPublicDataUpdated]);

  const effectiveAssets = useMemo(() => {
    const merged: Record<string, AssetSlot> = {};
    for (const [key, slot] of Object.entries(CAFE_ASSETS)) {
      const overrideUrl = bundle?.assetOverrides?.[key];
      merged[key] = overrideUrl ? {...slot, src: overrideUrl} : {...slot};
    }
    return merged;
  }, [bundle?.assetOverrides]);

  const mediaUsageMap = useMemo(
    () =>
      buildMediaUsageMap(
        bundle
          ? {
              brand: bundle.brand,
              siteSettings: bundle.siteSettings,
              assetOverrides: bundle.assetOverrides,
              works: bundle.works,
              roasting: bundle.roasting,
              notes: bundle.notes,
              notices: bundle.notices,
              radioTracks: bundle.radioTracks,
              pixelCollection: bundle.pixelCollection,
              cafeDecor: bundle.cafeDecor,
              scrapbookPosts: bundle.scrapbookPosts,
            }
          : null
      ),
    [bundle]
  );

  const viewStatRows = useMemo(() => {
    if (!bundle) return [];
    const rows: Array<{
      key: string;
      itemType: PostViewType;
      title: string;
      isPublic: boolean;
      count: number;
    }> = [];
    bundle.works.forEach((w) => {
      rows.push({
        key: `work__${w.id}`,
        itemType: 'work',
        title: w.title,
        isPublic: w.isPublic !== false,
        count: getViewCount(postViews, 'work', w.id),
      });
    });
    bundle.scrapbookPosts.forEach((p) => {
      rows.push({
        key: `scrapbook__${p.id}`,
        itemType: 'scrapbook',
        title: p.title,
        isPublic: p.status === 'published',
        count: getViewCount(postViews, 'scrapbook', p.id),
      });
    });
    bundle.notes.forEach((n) => {
      rows.push({
        key: `note__${n.id}`,
        itemType: 'note',
        title: n.title,
        isPublic: n.isPublic !== false,
        count: getViewCount(postViews, 'note', n.id),
      });
    });
    bundle.notices.forEach((n) => {
      rows.push({
        key: `notice__${n.id}`,
        itemType: 'notice',
        title: n.title,
        isPublic: n.isPublic !== false,
        count: getViewCount(postViews, 'notice', n.id),
      });
    });
    bundle.receipts.forEach((r) => {
      rows.push({
        key: `receipt__${r.id}`,
        itemType: 'receipt',
        title: `${r.workTitle} (${r.version})`,
        isPublic: r.isPublic !== false,
        count: getViewCount(postViews, 'receipt', r.id),
      });
    });
    bundle.roasting.forEach((r) => {
      rows.push({
        key: `roasting__${r.id}`,
        itemType: 'roasting',
        title: r.workingTitle,
        isPublic: r.isPublic !== false,
        count: getViewCount(postViews, 'roasting', r.id),
      });
    });
    bundle.radioTracks.forEach((t) => {
      rows.push({
        key: `radio__${t.id}`,
        itemType: 'radio',
        title: t.title,
        isPublic: t.isPublic !== false,
        count: getViewCount(postViews, 'radio', t.id),
      });
    });
    return rows.sort((a, b) => b.count - a.count || a.title.localeCompare(b.title, 'ko'));
  }, [bundle, postViews]);

  const totalViewsSum = useMemo(
    () => viewStatRows.reduce((acc, r) => acc + r.count, 0),
    [viewStatRows]
  );

  const filteredViewRows = useMemo(
    () =>
      viewFilterType === 'all'
        ? viewStatRows
        : viewStatRows.filter((r) => r.itemType === viewFilterType),
    [viewStatRows, viewFilterType]
  );

  const handleSelectTab = (nextTab: ConsoleTab) => {
    setMobileMenuOpen(false);
    if (nextTab === activeTab) return;
    if (isDirty) {
      setConfirmDialog({
        title: '저장하지 않은 변경사항',
        description:
          '현재 화면에 저장하지 않은 수정 내용이 있습니다. 저장하지 않고 다른 메뉴로 이동하시겠습니까?',
        confirmLabel: '이동하기',
        danger: true,
        onConfirm: () => {
          setIsDirty(false);
          setActiveTab(nextTab);
        },
      });
      return;
    }
    setActiveTab(nextTab);
  };

  const handleLeaveAdmin = () => {
    if (isDirty) {
      setConfirmDialog({
        title: '관리자 페이지 나가기',
        description: '저장하지 않은 변경사항이 사라집니다. 홈페이지로 돌아가시겠습니까?',
        confirmLabel: '홈으로 나가기',
        danger: true,
        onConfirm: () => {
          setIsDirty(false);
          onBackToHome();
        },
      });
      return;
    }
    onBackToHome();
  };

  const handleGoogleSignIn = async () => {
    setAuthBusy(true);
    setAuthError(null);
    try {
      const signedInUser = await signInAdminWithGoogle();
      const check = await verifyAdminUidRecord(signedInUser);
      if (check.error) {
        setAuthError(check.error);
      } else if (!check.isAdmin) {
        setAuthError('Google 계정은 확인되었으나 관리자 UID 목록(admins)에 등록되어 있지 않습니다.');
      }
    } catch (err) {
      const code =
        err && typeof err === 'object' && 'code' in err ? String((err as {code?: unknown}).code) : '';
      if (code === 'auth/unauthorized-domain') {
        const host = typeof window !== 'undefined' ? window.location.hostname : '';
        setAuthError(
          `현재 접속 도메인(${host})이 Firebase Authentication 승인된 도메인에 등록되지 않았습니다. Firebase Console → Authentication → Settings → 승인된 도메인에 "${host}"를 추가해 주세요.`
        );
      } else if (code === 'auth/popup-blocked') {
        setAuthError(
          '브라우저에서 로그인 팝업이 차단되었습니다. 팝업 차단을 해제하거나 미리보기를 새 탭에서 열어 다시 시도해 주세요.'
        );
      } else if (code === 'auth/popup-closed-by-user') {
        setAuthError('Google 로그인 창이 닫혔습니다. 다시 로그인 버튼을 눌러 주세요.');
      } else {
        setAuthError(
          formatSafeErrorMessage(
            err,
            'Google 로그인 창이 닫혔거나 인증에 실패했습니다.'
          )
        );
      }
    } finally {
      setAuthBusy(false);
    }
  };

  const handleRecheckAdmin = async () => {
    if (!session.user) return;
    setAuthBusy(true);
    const check = await verifyAdminUidRecord(session.user);
    setAuthBusy(false);
    if (check.isAdmin) {
      setSession((prev) => ({
        ...prev,
        isAdmin: true,
        checkingAdmin: false,
        adminCheckError: undefined,
      }));
    } else {
      setAuthError(
        check.error ||
          '아직 admins/{UID} 관리자 문서가 확인되지 않았습니다. Firebase Console 저장 여부를 확인하세요.'
      );
    }
  };

  const handleSignOut = async () => {
    await signOutAdmin();
    setIsDirty(false);
    setBundle(null);
    setAuthError(null);
  };

  const handleCopyUid = async (uid: string) => {
    try {
      await navigator.clipboard.writeText(uid);
      setUidCopied(true);
      window.setTimeout(() => setUidCopied(false), 2500);
    } catch {
      // ignore clipboard errors
    }
  };

  const handleRunMigration = async () => {
    if (!session.user || migrating) return;
    setMigrating(true);
    try {
      const res = await firestoreService.migrateInitialDataSafely(session.user.uid);
      if (res.alreadySeeded) {
        pushToast('info', '이미 초기 데이터가 등록되어 있어 기존 관리자 데이터를 보존했습니다.');
      } else {
        pushToast('success', `초기 데이터 ${res.migratedCount}건을 Firestore에 안전하게 등록했습니다.`);
      }
      await refreshAllAndPublic();
    } catch (err) {
      pushToast('error', `초기 데이터 등록 실패: ${formatSafeErrorMessage(err)}`);
    } finally {
      setMigrating(false);
    }
  };

  const handleRunLegacyPrivacySync = async () => {
    if (!session.user || syncingPrivacySplit) return;
    setSyncingPrivacySplit(true);
    try {
      const res = await firestoreService.migrateLegacyDataAndCleanPublicConfig();
      pushToast(
        'success',
        `보안 분리 완료: 캐릭터 ${res.migratedGuestsCount}명 이전(중복 ${res.skippedDuplicateGuestsCount}명 건너뜀), 공개 문서 정리 완료.`
      );
      await refreshAllAndPublic();
    } catch (err) {
      pushToast('error', `보안 분리·마이그레이션 실패: ${formatSafeErrorMessage(err)}`);
    } finally {
      setSyncingPrivacySplit(false);
    }
  };

  /* ------------------------------------------------------------------------ */
  /* AUTH GATE VIEWS                                                          */
  /* ------------------------------------------------------------------------ */

  if (!session.authReady || session.checkingAdmin) {
    return (
      <div className="flex min-h-[100dvh] items-center justify-center bg-[#F8EEDD] p-6 text-sm text-[#713D16] dark:bg-[#1A100C] dark:text-[#DCC3A3]">
        관리자 인증 세션 및 권한을 확인하는 중입니다...
      </div>
    );
  }

  if (!session.user || !session.isAdmin) {
    return (
      <div className="flex min-h-[100dvh] flex-col items-center justify-center bg-[#F8EEDD] px-4 py-10 text-[#302019] dark:bg-[#1A100C] dark:text-[#F8EEDD]">
        <div className="w-full max-w-xl rounded-sm border-2 border-[#713D16] bg-[#FBF5EA] p-6 shadow-xl sm:p-8 dark:border-[#AC7D55] dark:bg-[#241711]">
          <div className="flex items-center justify-between gap-3 border-b border-[#DCC3A3] pb-4 dark:border-[#4A3226]">
            <div className="flex items-center gap-3">
              <div className="flex h-12 w-12 items-center justify-center rounded-sm border border-[#DCC3A3] bg-[#F8EEDD] dark:border-[#4A3226] dark:bg-[#1B110C]">
                <PixelStaffDoor className="h-9 w-9" />
              </div>
              <div>
                <p className="font-pixel text-xs font-bold tracking-wider text-[#713D16] dark:text-[#AC7D55]">
                  UNMIND COFFEE · /admin
                </p>
                <h1 className="text-lg font-bold">STAFF ONLY 관리자 로그인</h1>
              </div>
            </div>
            <button
              type="button"
              onClick={onBackToHome}
              className="inline-flex items-center gap-1.5 rounded-sm border border-[#DCC3A3] px-3 py-1.5 text-xs font-semibold hover:border-[#713D16] dark:border-[#4A3226]"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              <span>카페 홈</span>
            </button>
          </div>

          {!session.user ? (
            <div className="mt-6 space-y-4">
              <p className="text-sm leading-relaxed text-[#302019]/85 dark:text-[#DCC3A3]">
                이 경로는 UNMIND COFFEE 운영자 전용 백오피스입니다. Firestore{' '}
                <code className="font-mono-tabular">admins/&#123;UID&#125;</code>에 등록된
                관리자 Google 계정으로만 로그인할 수 있습니다.
              </p>

              {authError && (
                <div className="flex items-start gap-2 rounded-sm border border-[#B4463C] bg-[#B4463C]/12 p-3 text-xs text-[#7A1F18] dark:text-[#F4ACA4]">
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                  <span>{authError}</span>
                </div>
              )}

              <button
                type="button"
                disabled={authBusy}
                onClick={handleGoogleSignIn}
                className="flex w-full items-center justify-center gap-2 rounded-sm bg-[#713D16] px-5 py-3 text-sm font-bold text-[#F8EEDD] transition-colors hover:bg-[#5B3010] disabled:opacity-50 dark:bg-[#AC7D55] dark:text-[#1A100C]"
              >
                <Lock className="h-4 w-4" />
                <span>{authBusy ? 'Google 인증 진행 중...' : 'Google 계정으로 관리자 로그인'}</span>
              </button>
            </div>
          ) : (
            <div className="mt-6 space-y-4">
              <div className="flex items-start gap-2.5 rounded-sm border border-[#B4463C] bg-[#B4463C]/10 p-4 text-xs leading-relaxed text-[#7A1F18] dark:text-[#F4ACA4]">
                <ShieldAlert className="mt-0.5 h-5 w-5 shrink-0" />
                <div>
                  <p className="font-bold">접근 권한 없음 — 미등록 계정</p>
                  <p className="mt-1">
                    로그인된 계정({session.user.email || '이메일 미확인'})은 관리자 UID 목록에
                    포함되어 있지 않으므로 모든 관리 권한이 차단되었습니다.
                  </p>
                </div>
              </div>

              {(authError || session.adminCheckError) && (
                <div className="flex items-start gap-2 rounded-sm border border-[#B4463C] bg-[#B4463C]/12 p-3 text-xs text-[#7A1F18] dark:text-[#F4ACA4]">
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                  <span>{authError || session.adminCheckError}</span>
                </div>
              )}

              <div className="rounded-sm border border-[#DCC3A3] bg-[#F3E6D0] p-4 text-xs dark:border-[#4A3226] dark:bg-[#1B110C]">
                <p className="font-bold text-[#713D16] dark:text-[#AC7D55]">
                  최초 관리자 UID 등록 방법 (Firebase Console)
                </p>
                <div className="mt-2 flex flex-wrap items-center gap-2 rounded-xs border border-[#DCC3A3] bg-[#F8EEDD] px-3 py-2 font-mono-tabular dark:border-[#4A3226] dark:bg-[#241711]">
                  <span className="min-w-0 flex-1 truncate">UID: {session.user.uid}</span>
                  <button
                    type="button"
                    onClick={() => handleCopyUid(session.user!.uid)}
                    className="inline-flex items-center gap-1 rounded-xs bg-[#713D16] px-2.5 py-1 text-[11px] font-semibold text-[#F8EEDD] dark:bg-[#AC7D55] dark:text-[#1A100C]"
                  >
                    <Copy className="h-3 w-3" />
                    <span>{uidCopied ? '복사됨' : 'UID 복사'}</span>
                  </button>
                </div>
                <ol className="mt-2.5 list-decimal space-y-1 pl-4 text-[#302019]/85 dark:text-[#DCC3A3]">
                  <li>Firebase Console → Firestore Database → 데이터 탭 이동</li>
                  <li>컬렉션 시작 ID: <code>admins</code> 입력</li>
                  <li>문서 ID에 위에서 복사한 내 UID 입력</li>
                  <li>필드 추가: 이름 <code>role</code> · 유형 <code>string</code> · 값 <code>admin</code> 저장</li>
                  <li>저장 후 이 페이지를 새로고침하면 즉시 관리자 콘솔이 열립니다.</li>
                </ol>
              </div>

              <div className="flex flex-wrap justify-between gap-2">
                <button
                  type="button"
                  disabled={authBusy}
                  onClick={handleRecheckAdmin}
                  className="inline-flex items-center gap-1.5 rounded-sm border border-[#713D16] px-4 py-2 text-xs font-semibold text-[#713D16] disabled:opacity-50 dark:border-[#AC7D55] dark:text-[#F5DFA4]"
                >
                  <RefreshCw className={`h-3.5 w-3.5 ${authBusy ? 'animate-spin' : ''}`} />
                  <span>권한 다시 확인</span>
                </button>
                <button
                  type="button"
                  onClick={handleSignOut}
                  className="inline-flex items-center gap-1.5 rounded-sm bg-[#302019] px-4 py-2 text-xs font-semibold text-[#F8EEDD]"
                >
                  <LogOut className="h-3.5 w-3.5" />
                  <span>로그아웃</span>
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    );
  }

  /* ------------------------------------------------------------------------ */
  /* AUTHENTICATED ADMIN CONSOLE                                              */
  /* ------------------------------------------------------------------------ */

  const navItems: Array<{id: ConsoleTab; label: string; icon: React.ReactNode; badge?: number}> = [
    {id: 'dashboard', label: '대시보드', icon: <LayoutDashboard className="h-4 w-4" />},
    {
      id: 'works',
      label: '작품 · 시리즈',
      icon: <BookOpen className="h-4 w-4" />,
      badge: bundle?.works.length,
    },
    {
      id: 'guests',
      label: '손님 캐릭터',
      icon: <Users className="h-4 w-4" />,
      badge: bundle?.siteSettings.cafeGuests?.length ?? 0,
    },
    {
      id: 'pixelCollection',
      label: '도트 보관함 · 장식',
      icon: <FolderOpen className="h-4 w-4" />,
      badge: bundle?.pixelCollection.length ?? 0,
    },
    {
      id: 'notices',
      label: '공지 · 게시판',
      icon: <Megaphone className="h-4 w-4" />,
      badge: bundle?.notices.length,
    },
    {
      id: 'scrapbook',
      label: 'SCRAPBOOK',
      icon: <NotebookPen className="h-4 w-4" />,
      badge: bundle?.scrapbookPosts.length ?? 0,
    },
    {
      id: 'letters',
      label: '익명 쪽지함',
      icon: <Inbox className="h-4 w-4" />,
      badge: bundle?.unreadLettersCount,
    },
    {
      id: 'radio',
      label: '음악 · 가사',
      icon: <Music className="h-4 w-4" />,
      badge: bundle?.radioTracks.length,
    },
    {id: 'assets', label: '이미지 · 미디어', icon: <ImageIcon className="h-4 w-4" />},
    {id: 'settings', label: '환경 · 사이트 설정', icon: <Settings className="h-4 w-4" />},
    {id: 'backup', label: '백업 · 복원', icon: <FileJson className="h-4 w-4" />},
  ];

  const publicWorksCount = bundle ? bundle.works.filter((w) => w.isPublic !== false).length : 0;
  const privateWorksCount = bundle ? bundle.works.length - publicWorksCount : 0;

  return (
    <div className="flex min-h-[100dvh] flex-col bg-[#F8EEDD] text-[#302019] dark:bg-[#1A100C] dark:text-[#F8EEDD]">
      {/* Top Bar */}
      <header className="sticky top-0 z-30 border-b border-[#4A3226] bg-[#302019] px-4 py-3 text-[#F8EEDD] dark:bg-[#140C09]">
        <div className="mx-auto flex max-w-[1440px] items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setMobileMenuOpen((p) => !p)}
              className="inline-flex h-9 w-9 items-center justify-center rounded-sm border border-[#5E4132] lg:hidden"
              aria-label="관리자 메뉴"
            >
              {mobileMenuOpen ? <X className="h-4 w-4" /> : <Menu className="h-4 w-4" />}
            </button>
            <PixelStaffDoor className="h-8 w-8 shrink-0" />
            <div>
              <p className="font-pixel text-[11px] text-[#AC7D55]">UNMIND COFFEE · /admin</p>
              <h1 className="text-sm font-bold sm:text-base">
                {bundle?.brand.brandName ?? 'UNMIND COFFEE'} 관리자 백오피스
              </h1>
            </div>
            {isDirty && (
              <span className="rounded-xs bg-[#B4463C] px-2 py-0.5 text-[11px] font-semibold text-[#F8EEDD]">
                미저장 변경 있음
              </span>
            )}
          </div>

          <div className="flex items-center gap-2">
            <span className="hidden font-mono-tabular text-xs text-[#DCC3A3] md:inline">
              {session.user.email}
            </span>
            <button
              type="button"
              onClick={handleLeaveAdmin}
              className="inline-flex items-center gap-1.5 rounded-sm border border-[#5E4132] px-3 py-1.5 text-xs font-semibold text-[#F5DFA4] hover:border-[#AC7D55]"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              <span>카페로</span>
            </button>
            <button
              type="button"
              onClick={handleSignOut}
              className="inline-flex items-center gap-1.5 rounded-sm bg-[#713D16] px-3 py-1.5 text-xs font-semibold text-[#F8EEDD] hover:bg-[#5B3010]"
            >
              <LogOut className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">로그아웃</span>
            </button>
          </div>
        </div>
      </header>

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <nav className="border-b border-[#DCC3A3] bg-[#F3E6D0] p-3 lg:hidden dark:border-[#4A3226] dark:bg-[#241711]">
          <div className="grid grid-cols-2 gap-1.5">
            {navItems.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => handleSelectTab(item.id)}
                className={`flex items-center justify-between gap-2 rounded-sm border px-3 py-2 text-xs font-semibold ${
                  activeTab === item.id
                    ? 'border-[#713D16] bg-[#713D16] text-[#F8EEDD] dark:border-[#AC7D55] dark:bg-[#AC7D55] dark:text-[#1A100C]'
                    : 'border-[#DCC3A3] bg-[#F8EEDD] dark:border-[#4A3226] dark:bg-[#1B110C]'
                }`}
              >
                <span className="flex items-center gap-1.5 truncate">
                  {item.icon}
                  <span className="truncate">{item.label}</span>
                </span>
                {item.badge !== undefined && (
                  <span className="font-mono-tabular text-[11px]">{item.badge}</span>
                )}
              </button>
            ))}
          </div>
        </nav>
      )}

      {/* Main Split Workspace */}
      <div className="mx-auto flex w-full max-w-[1440px] flex-1 gap-6 p-4 sm:p-6">
        {/* Desktop Collapsible Sidebar */}
        <aside
          className={`hidden shrink-0 flex-col rounded-sm border border-[#DCC3A3] bg-[#FBF5EA] p-2.5 transition-all lg:flex dark:border-[#4A3226] dark:bg-[#241711] ${
            sidebarCollapsed ? 'w-16' : 'w-60'
          }`}
        >
          <div className="mb-2 flex items-center justify-between border-b border-[#DCC3A3] pb-2 dark:border-[#4A3226]">
            {!sidebarCollapsed && (
              <span className="px-2 font-pixel text-[11px] font-bold text-[#713D16] dark:text-[#AC7D55]">
                ADMIN MENU
              </span>
            )}
            <button
              type="button"
              onClick={() => setSidebarCollapsed((c) => !c)}
              className="mx-auto rounded-xs p-1.5 text-[#713D16] hover:bg-[#F3E6D0] dark:text-[#AC7D55] dark:hover:bg-[#1B110C]"
              title={sidebarCollapsed ? '사이드바 펼치기' : '사이드바 접기'}
            >
              {sidebarCollapsed ? (
                <PanelLeftOpen className="h-4 w-4" />
              ) : (
                <PanelLeftClose className="h-4 w-4" />
              )}
            </button>
          </div>

          <div className="space-y-1">
            {navItems.map((item) => {
              const active = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handleSelectTab(item.id)}
                  title={item.label}
                  className={`flex w-full items-center justify-between gap-2 rounded-sm px-3 py-2.5 text-left text-xs font-semibold transition-colors ${
                    active
                      ? 'bg-[#713D16] text-[#F8EEDD] dark:bg-[#AC7D55] dark:text-[#1A100C]'
                      : 'text-[#302019] hover:bg-[#F3E6D0] dark:text-[#DCC3A3] dark:hover:bg-[#1B110C]'
                  }`}
                >
                  <span className="flex min-w-0 items-center gap-2.5">
                    <span className="shrink-0">{item.icon}</span>
                    {!sidebarCollapsed && <span className="truncate">{item.label}</span>}
                  </span>
                  {!sidebarCollapsed && item.badge !== undefined && (
                    <span className="shrink-0 font-mono-tabular text-[11px] opacity-85">
                      {item.badge}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </aside>

        {/* Main Content Panel */}
        <main className="min-w-0 flex-1 space-y-6">
          {/* One-Time Initial Migration Banner */}
          {bundle && !bundle.seeded && (
            <div className="flex flex-wrap items-center justify-between gap-4 rounded-sm border-2 border-[#AC7D55] bg-[#F3E6D0] p-4 text-xs dark:border-[#AC7D55] dark:bg-[#241711]">
              <div>
                <p className="flex items-center gap-1.5 font-bold text-[#713D16] dark:text-[#F5DFA4]">
                  <Sparkles className="h-4 w-4" />
                  <span>초기 데이터(작품·에셋·라디오 OST 11곡) Firestore 안전 마이그레이션</span>
                </p>
                <p className="mt-1 text-[#302019]/85 dark:text-[#DCC3A3]">
                  현재 Firestore에 초기 시드 마커가 없습니다. 아래 버튼을 누르면 기존 mockCatalog·이미지 경로·OST 11곡을 1회만 등록하며, 재실행·재배포 시 관리자 수정 데이터를 절대 덮어쓰지 않습니다.
                </p>
              </div>
              <button
                type="button"
                disabled={migrating}
                onClick={handleRunMigration}
                className="shrink-0 rounded-sm bg-[#713D16] px-4 py-2.5 font-semibold text-[#F8EEDD] hover:bg-[#5B3010] disabled:opacity-50 dark:bg-[#AC7D55] dark:text-[#1A100C]"
              >
                {migrating ? '마이그레이션 중...' : '초기 데이터 1회 안전 가져오기'}
              </button>
            </div>
          )}

          {/* Legacy Public Privacy Cleanup & Guest Migration Banner */}
          {bundle &&
            bundle.rulesStatus.cafeGuestsReady &&
            bundle.legacySecuritySync.needsSync && (
              <div className="flex flex-wrap items-center justify-between gap-4 rounded-sm border-2 border-[#B4463C] bg-[#B4463C]/10 p-4 text-xs dark:bg-[#2A1412]">
                <div>
                  <p className="flex items-center gap-1.5 font-bold text-[#7A1F18] dark:text-[#F4ACA4]">
                    <ShieldAlert className="h-4 w-4 shrink-0" />
                    <span>공개 문서(site_settings) 비공개 데이터 분리 및 캐릭터 안전 마이그레이션 필요</span>
                  </p>
                  <p className="mt-1 text-[#302019]/85 dark:text-[#DCC3A3]">
                    기존 <code>public_config/site_settings</code>에 잔존한 항목: 캐릭터 스냅샷{' '}
                    {bundle.legacySecuritySync.legacyGuestsInPublicDoc}건(비공개{' '}
                    {bundle.legacySecuritySync.hiddenGuestsInPublicDoc}건) · 비공개 작품 메타{' '}
                    {bundle.legacySecuritySync.hiddenWorkMetaInPublicDoc}건 · 비공개 페어링{' '}
                    {bundle.legacySecuritySync.hiddenPairingItemsInPublicDoc}건 · 비공개 시리즈{' '}
                    {bundle.legacySecuritySync.hiddenSeriesInPublicDoc}건.
                  </p>
                </div>
                <button
                  type="button"
                  disabled={syncingPrivacySplit}
                  onClick={handleRunLegacyPrivacySync}
                  className="shrink-0 rounded-sm bg-[#8C2B22] px-4 py-2.5 font-semibold text-[#F8EEDD] hover:bg-[#701F18] disabled:opacity-50"
                >
                  {syncingPrivacySplit
                    ? '검증 및 정리 중...'
                    : '검증 후 비공개 데이터 분리 실행'}
                </button>
              </div>
            )}

          <MediaUsageProvider usageMap={mediaUsageMap}>
          <div className="rounded-sm border border-[#DCC3A3] bg-[#FBF5EA] p-5 sm:p-6 dark:border-[#4A3226] dark:bg-[#241711]">
            {loadingData && !bundle ? (
              <div className="py-16 text-center text-sm text-[#713D16] dark:text-[#DCC3A3]">
                Firestore 데이터를 불러오는 중입니다...
              </div>
            ) : !bundle ? (
              <div className="py-12 text-center text-sm text-[#8C2B22]">
                데이터를 불러오지 못했습니다. 새로고침해 주세요.
              </div>
            ) : (
              <>
                {activeTab === 'dashboard' && (
                  <div className="space-y-6">
                    <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#DCC3A3] pb-4 dark:border-[#4A3226]">
                      <div>
                        <p className="font-pixel text-xs font-semibold text-[#713D16] dark:text-[#AC7D55]">
                          OPERATIONS DASHBOARD
                        </p>
                        <h2 className="mt-1 text-xl font-bold">카페 운영 현황 요약</h2>
                      </div>
                      <button
                        type="button"
                        onClick={loadWorkspace}
                        className="inline-flex items-center gap-1.5 rounded-sm border border-[#DCC3A3] bg-[#F8EEDD] px-3 py-2 text-xs font-semibold dark:border-[#4A3226] dark:bg-[#1B110C]"
                      >
                        <RefreshCw className={`h-3.5 w-3.5 ${loadingData ? 'animate-spin' : ''}`} />
                        <span>새로고침</span>
                      </button>
                    </div>

                    {/* 4 KPI Cards */}
                    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
                      <div className="rounded-sm border border-[#DCC3A3] bg-[#F8EEDD] p-4 dark:border-[#4A3226] dark:bg-[#1B110C]">
                        <p className="text-xs font-semibold text-[#713D16] dark:text-[#AC7D55]">
                          전체 등록 작품
                        </p>
                        <p className="mt-2 font-mono-tabular text-3xl font-bold">
                          {bundle.works.length}
                        </p>
                        <p className="mt-1 text-xs opacity-75">
                          공개 {publicWorksCount} · 비공개 {privateWorksCount}
                        </p>
                      </div>

                      <div className="rounded-sm border border-[#DCC3A3] bg-[#F8EEDD] p-4 dark:border-[#4A3226] dark:bg-[#1B110C]">
                        <p className="text-xs font-semibold text-[#713D16] dark:text-[#AC7D55]">
                          안 읽은 익명 쪽지
                        </p>
                        <p className="mt-2 font-mono-tabular text-3xl font-bold">
                          {bundle.unreadLettersCount}
                        </p>
                        <p className="mt-1 text-xs opacity-75">
                          최근 수신 {bundle.recentLetters.length}건 로드됨
                        </p>
                      </div>

                      <div className="rounded-sm border border-[#DCC3A3] bg-[#F8EEDD] p-4 dark:border-[#4A3226] dark:bg-[#1B110C]">
                        <p className="text-xs font-semibold text-[#713D16] dark:text-[#AC7D55]">
                          공지 · OST 트랙
                        </p>
                        <p className="mt-2 font-mono-tabular text-3xl font-bold">
                          {bundle.notices.length} / {bundle.radioTracks.length}
                        </p>
                        <p className="mt-1 text-xs opacity-75">공지사항 / CAFÉ RADIO</p>
                      </div>

                      <div className="rounded-sm border border-[#DCC3A3] bg-[#F8EEDD] p-4 dark:border-[#4A3226] dark:bg-[#1B110C]">
                        <p className="flex items-center gap-1.5 text-xs font-semibold text-[#713D16] dark:text-[#AC7D55]">
                          <Database className="h-3.5 w-3.5" />
                          <span>Cloud Firestore 상태</span>
                        </p>
                        <p className="mt-2 font-mono-tabular text-lg font-bold text-[#566B50] dark:text-[#96B78B]">
                          {connState?.connected
                            ? `연결 정상 (${connState.latencyMs ?? 0}ms)`
                            : '연결 확인 필요'}
                        </p>
                        <p className="mt-1 truncate font-mono-tabular text-[11px] opacity-75">
                          {connState?.projectId ?? '-'}
                        </p>
                      </div>
                    </div>

                    {/* Quick Jump Shortcuts */}
                    <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4 lg:grid-cols-8">
                      {[
                        {tab: 'works' as const, label: '작품 추가·수정'},
                        {tab: 'guests' as const, label: '손님 캐릭터 배치'},
                        {tab: 'pixelCollection' as const, label: '도트 보관함 · 장식'},
                        {tab: 'notices' as const, label: '공지 작성'},
                        {tab: 'letters' as const, label: '쪽지함 열기'},
                        {tab: 'radio' as const, label: '음원·가사 편집'},
                        {tab: 'assets' as const, label: '이미지 URL 교체'},
                        {tab: 'settings' as const, label: '분위기·점검 설정'},
                      ].map((q) => (
                        <button
                          key={q.tab}
                          type="button"
                          onClick={() => handleSelectTab(q.tab)}
                          className="rounded-sm border border-[#713D16] bg-[#F3E6D0] px-3 py-2.5 text-xs font-bold text-[#713D16] transition-colors hover:bg-[#713D16] hover:text-[#F8EEDD] dark:border-[#AC7D55] dark:bg-[#1B110C] dark:text-[#F5DFA4] dark:hover:bg-[#AC7D55] dark:hover:text-[#1A100C]"
                        >
                          {q.label}
                        </button>
                      ))}
                    </div>

                    {/* Admin-Only Per-Item View Count Summary */}
                    <section className="rounded-sm border border-[#DCC3A3] bg-[#F8EEDD] p-4 dark:border-[#4A3226] dark:bg-[#1B110C]">
                      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#DCC3A3] pb-3 dark:border-[#4A3226]">
                        <div>
                          <h3 className="flex items-center gap-1.5 text-sm font-bold text-[#302019] dark:text-[#F8EEDD]">
                            <BarChart3 className="h-4 w-4 text-[#713D16] dark:text-[#AC7D55]" />
                            <span>게시물별 조회수 현황 (관리자 전용)</span>
                          </h3>
                          <p className="mt-0.5 text-[11px] text-[#713D16]/85 dark:text-[#DCC3A3]/75">
                            일반 방문자에게는 노출되지 않으며, 동일 세션 내 중복 조회는 1회로 집계됩니다.
                          </p>
                        </div>
                        <div className="inline-flex items-center gap-1.5 rounded-xs border border-[#DCC3A3] bg-[#FBF5EA] px-3 py-1.5 text-xs font-bold dark:border-[#4A3226] dark:bg-[#241711]">
                          <Eye className="h-3.5 w-3.5 text-[#713D16] dark:text-[#AC7D55]" />
                          <span className="font-mono-tabular">
                            누적 {totalViewsSum.toLocaleString('ko-KR')}회
                          </span>
                        </div>
                      </div>

                      <div className="mt-3 flex flex-wrap items-center gap-1.5 text-[11px]">
                        {(
                          [
                            'all',
                            'work',
                            'scrapbook',
                            'note',
                            'notice',
                            'receipt',
                            'roasting',
                            'radio',
                          ] as const
                        ).map((typeKey) => (
                          <button
                            key={typeKey}
                            type="button"
                            onClick={() => setViewFilterType(typeKey)}
                            className={`rounded-xs border px-2.5 py-1 font-semibold transition-colors ${
                              viewFilterType === typeKey
                                ? 'border-[#713D16] bg-[#713D16] text-[#F8EEDD] dark:border-[#AC7D55] dark:bg-[#AC7D55] dark:text-[#1A100C]'
                                : 'border-[#DCC3A3] bg-[#FBF5EA] text-[#302019]/80 hover:border-[#AC7D55] dark:border-[#4A3226] dark:bg-[#241711] dark:text-[#DCC3A3]'
                            }`}
                          >
                            {typeKey === 'all' ? '전체' : POST_VIEW_TYPE_LABELS[typeKey]}
                          </button>
                        ))}
                      </div>

                      <div className="mt-3 max-h-72 overflow-y-auto rounded-xs border border-[#DCC3A3] bg-[#FBF5EA] dark:border-[#4A3226] dark:bg-[#241711]">
                        {filteredViewRows.length === 0 ? (
                          <p className="py-6 text-center text-xs opacity-70">
                            집계 대상 게시물이 없습니다.
                          </p>
                        ) : (
                          <table className="w-full text-left text-xs">
                            <thead className="sticky top-0 border-b border-[#DCC3A3] bg-[#F3E6D0] text-[11px] font-semibold text-[#713D16] dark:border-[#4A3226] dark:bg-[#1E130E] dark:text-[#AC7D55]">
                              <tr>
                                <th className="px-3 py-2">분류</th>
                                <th className="px-3 py-2">게시물 / 작품</th>
                                <th className="hidden px-3 py-2 sm:table-cell">상태</th>
                                <th className="px-3 py-2 text-right">조회수</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-[#DCC3A3]/60 dark:divide-[#4A3226]/70">
                              {filteredViewRows.slice(0, 50).map((row) => (
                                <tr key={row.key}>
                                  <td className="whitespace-nowrap px-3 py-2 text-[11px] font-semibold text-[#713D16] dark:text-[#AC7D55]">
                                    {POST_VIEW_TYPE_LABELS[row.itemType]}
                                  </td>
                                  <td className="max-w-[260px] truncate px-3 py-2 font-medium text-[#302019] dark:text-[#F8EEDD]">
                                    {row.title}
                                  </td>
                                  <td className="hidden whitespace-nowrap px-3 py-2 text-[11px] sm:table-cell">
                                    {row.isPublic ? (
                                      <span className="text-[#3F5739] dark:text-[#96B78B]">
                                        공개
                                      </span>
                                    ) : (
                                      <span className="text-[#8C2B22] dark:text-[#F4ACA4]">
                                        비공개
                                      </span>
                                    )}
                                  </td>
                                  <td className="whitespace-nowrap px-3 py-2 text-right font-mono-tabular font-bold text-[#302019] dark:text-[#F8EEDD]">
                                    {row.count.toLocaleString('ko-KR')}
                                  </td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        )}
                      </div>
                    </section>

                    {/* Recent Letters + Recent Audit Logs + Recent Works/Notices */}
                    <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
                      <section className="rounded-sm border border-[#DCC3A3] bg-[#F8EEDD] p-4 dark:border-[#4A3226] dark:bg-[#1B110C]">
                        <div className="flex items-center justify-between border-b border-[#DCC3A3] pb-2 dark:border-[#4A3226]">
                          <h3 className="text-sm font-bold">최근 받은 익명 쪽지</h3>
                          <button
                            type="button"
                            onClick={() => handleSelectTab('letters')}
                            className="text-xs font-semibold text-[#713D16] hover:underline dark:text-[#AC7D55]"
                          >
                            전체 보기 →
                          </button>
                        </div>
                        <div className="mt-3 space-y-2 text-xs">
                          {bundle.recentLetters.length === 0 ? (
                            <p className="py-4 text-center opacity-70">아직 받은 쪽지가 없습니다.</p>
                          ) : (
                            bundle.recentLetters.slice(0, 5).map((ltr) => (
                              <div
                                key={ltr.id}
                                className="rounded-xs border border-[#DCC3A3]/70 bg-[#FBF5EA] p-2.5 dark:border-[#4A3226] dark:bg-[#241711]"
                              >
                                <div className="flex items-center justify-between gap-2 text-[11px] text-[#713D16] dark:text-[#AC7D55]">
                                  <span className="font-bold">
                                    {ltr.nickname} · {ltr.topic}
                                  </span>
                                  <span className="font-mono-tabular">
                                    {formatKoreanDateTime(ltr.createdAtMs)}
                                  </span>
                                </div>
                                <p className="mt-1 line-clamp-2">{ltr.message}</p>
                              </div>
                            ))
                          )}
                        </div>
                      </section>

                      <section className="rounded-sm border border-[#DCC3A3] bg-[#F8EEDD] p-4 dark:border-[#4A3226] dark:bg-[#1B110C]">
                        <h3 className="border-b border-[#DCC3A3] pb-2 text-sm font-bold dark:border-[#4A3226]">
                          최근 관리자 수정 내역
                        </h3>
                        <div className="mt-3 space-y-2 text-xs">
                          {bundle.auditLogs.length === 0 ? (
                            <p className="py-4 text-center opacity-70">기록된 수정 내역이 없습니다.</p>
                          ) : (
                            bundle.auditLogs.slice(0, 6).map((log) => (
                              <div
                                key={log.id}
                                className="flex items-center justify-between gap-2 rounded-xs border border-[#DCC3A3]/70 bg-[#FBF5EA] px-3 py-2 dark:border-[#4A3226] dark:bg-[#241711]"
                              >
                                <span className="truncate font-medium">
                                  [{log.action}] {log.targetTitle}
                                </span>
                                <span className="shrink-0 font-mono-tabular text-[11px] opacity-70">
                                  {formatKoreanDateTime(log.createdAtMs)}
                                </span>
                              </div>
                            ))
                          )}
                        </div>
                      </section>
                    </div>

                    <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
                      <section className="rounded-sm border border-[#DCC3A3] bg-[#F8EEDD] p-4 text-xs dark:border-[#4A3226] dark:bg-[#1B110C]">
                        <h3 className="border-b border-[#DCC3A3] pb-2 text-sm font-bold dark:border-[#4A3226]">
                          최근 등록 작품 및 공지
                        </h3>
                        <div className="mt-3 space-y-2">
                          {bundle.works.slice(0, 3).map((w) => (
                            <div key={w.id} className="flex items-center justify-between">
                              <span className="font-semibold">[작품] {w.title}</span>
                              <span className="font-mono-tabular opacity-75">{w.releasedAt}</span>
                            </div>
                          ))}
                          {bundle.notices.slice(0, 3).map((n) => (
                            <div key={n.id} className="flex items-center justify-between">
                              <span className="font-semibold">[공지] {n.title}</span>
                              <span className="font-mono-tabular opacity-75">{n.publishedAt}</span>
                            </div>
                          ))}
                        </div>
                      </section>

                      <section className="rounded-sm border border-[#DCC3A3] bg-[#F8EEDD] p-4 text-xs dark:border-[#4A3226] dark:bg-[#1B110C]">
                        <h3 className="border-b border-[#DCC3A3] pb-2 text-sm font-bold dark:border-[#4A3226]">
                          방문자 통계 안내
                        </h3>
                        <p className="mt-3 leading-relaxed opacity-85">
                          Firestore 무료 요금제 쓰기 한도를 보호하기 위해 홈페이지 방문 시 DB 카운터 쓰기를 발생시키지 않습니다. 실시간 방문자·페이지뷰 통계가 필요하시면 Cloudflare Pages 대시보드의 무료 <strong>Web Analytics</strong>를 활성화하세요.
                        </p>
                      </section>
                    </div>
                  </div>
                )}

                {activeTab === 'works' && (
                  <AdminWorksSection
                    works={bundle.works}
                    siteSettings={bundle.siteSettings}
                    roasting={bundle.roasting}
                    notes={bundle.notes}
                    receipts={bundle.receipts}
                    assets={effectiveAssets}
                    pixelCollection={bundle.pixelCollection}
                    postViews={postViews}
                    onReload={refreshAllAndPublic}
                    onToast={pushToast}
                    onRequestConfirm={setConfirmDialog}
                    onDirtyChange={setIsDirty}
                  />
                )}

                {activeTab === 'guests' && (
                  <AdminGuestsSection
                    siteSettings={bundle.siteSettings}
                    brand={bundle.brand}
                    environment={bundle.environment}
                    works={bundle.works}
                    assets={effectiveAssets}
                    pixelCollection={bundle.pixelCollection}
                    rulesStatus={bundle.rulesStatus}
                    onReload={refreshAllAndPublic}
                    onToast={pushToast}
                    onRequestConfirm={setConfirmDialog}
                    onDirtyChange={setIsDirty}
                  />
                )}

                {activeTab === 'pixelCollection' && (
                  <AdminPixelCollectionSection
                    items={bundle.pixelCollection}
                    decorPlacements={bundle.cafeDecor}
                    guests={bundle.siteSettings.cafeGuests ?? []}
                    works={bundle.works}
                    brand={bundle.brand}
                    environment={bundle.environment}
                    siteSettings={bundle.siteSettings}
                    assets={effectiveAssets}
                    rulesStatus={bundle.rulesStatus}
                    onReload={refreshAllAndPublic}
                    onToast={pushToast}
                    onRequestConfirm={setConfirmDialog}
                    onDirtyChange={setIsDirty}
                  />
                )}

                {activeTab === 'notices' && (
                  <AdminNoticesSection
                    notices={bundle.notices}
                    siteSettings={bundle.siteSettings}
                    postViews={postViews}
                    onSaveSiteSettings={async (next) => {
                      await firestoreService.savePublicConfig(
                        'site_settings',
                        next as unknown as Record<string, unknown>,
                        '게시판 운영 설정 변경'
                      );
                      await refreshAllAndPublic();
                    }}
                    onReload={refreshAllAndPublic}
                    onToast={pushToast}
                    onRequestConfirm={setConfirmDialog}
                    onDirtyChange={setIsDirty}
                  />
                )}

                {activeTab === 'scrapbook' && (
                  <AdminScrapbookSection
                    posts={bundle.scrapbookPosts}
                    categories={bundle.scrapbookCategories}
                    scrapbookEnabled={bundle.siteSettings.scrapbookEnabled !== false}
                    rulesReady={bundle.rulesStatus.scrapbookReady}
                    postViews={postViews}
                    pendingImport={pendingScrapbookImport}
                    onConsumePendingImport={() => setPendingScrapbookImport(null)}
                    onToggleScrapbookEnabled={async (enabled) => {
                      const nextNav = bundle.siteSettings.navMenuItems.map((item) =>
                        item.id === 'scrapbook' ? {...item, visible: enabled} : item
                      );
                      await firestoreService.savePublicConfig(
                        'site_settings',
                        {
                          ...bundle.siteSettings,
                          scrapbookEnabled: enabled,
                          navMenuItems: nextNav,
                        },
                        enabled ? 'SCRAPBOOK 메뉴 ON' : 'SCRAPBOOK 메뉴 OFF'
                      );
                      await refreshAllAndPublic();
                    }}
                    onReload={refreshAllAndPublic}
                    onToast={pushToast}
                    onRequestConfirm={setConfirmDialog}
                    onDirtyChange={setIsDirty}
                  />
                )}

                {activeTab === 'letters' && (
                  <AdminInboxSection
                    letterPolicy={bundle.letterPolicy}
                    lettersEnabled={bundle.siteSettings.lettersEnabled}
                    guestbookCount={
                      bundle.notices.filter((n) => n.category === '방문자 방명록').length
                    }
                    onNoticePublished={refreshAllAndPublic}
                    onImportFanartToScrapbook={(draft) => {
                      setPendingScrapbookImport(draft);
                      setActiveTab('scrapbook');
                    }}
                    onSaveLetterPolicy={async (nextPolicy, lettersEnabled) => {
                      await firestoreService.saveLetterPolicy(nextPolicy);
                      await firestoreService.savePublicConfig(
                        'site_settings',
                        {
                          ...bundle.siteSettings,
                          lettersEnabled,
                          letterForbiddenNotice: nextPolicy.forbiddenNotice,
                        },
                        '익명 쪽지 수신/안내 문구 동기화'
                      );
                      await refreshAllAndPublic();
                    }}
                    onRefreshDashboardCounts={loadWorkspace}
                    onToast={pushToast}
                    onRequestConfirm={setConfirmDialog}
                    onDirtyChange={setIsDirty}
                  />
                )}

                {activeTab === 'radio' && (
                  <AdminRadioSection
                    tracks={bundle.radioTracks}
                    works={bundle.works}
                    postViews={postViews}
                    onReload={refreshAllAndPublic}
                    onToast={pushToast}
                    onRequestConfirm={setConfirmDialog}
                    onDirtyChange={setIsDirty}
                  />
                )}

                {activeTab === 'assets' && (
                  <div className="space-y-5">
                    <div className="inline-flex rounded-sm border border-[#DCC3A3] bg-[#F3E6D0] p-1 dark:border-[#4A3226] dark:bg-[#1B110C]">
                      <button
                        type="button"
                        onClick={() => {
                          if (assetsSubTab === 'registry') return;
                          setAssetsSubTab('registry');
                        }}
                        className={`rounded-xs px-3.5 py-1.5 text-xs font-semibold transition-colors ${
                          assetsSubTab === 'registry'
                            ? 'bg-[#713D16] text-[#F8EEDD] dark:bg-[#AC7D55] dark:text-[#1A100C]'
                            : 'text-[#302019] hover:bg-[#FBF5EA] dark:text-[#DCC3A3] dark:hover:bg-[#241711]'
                        }`}
                      >
                        이미지 URL 교체
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          if (assetsSubTab === 'uploads') return;
                          if (isDirty) {
                            setConfirmDialog({
                              title: '저장하지 않은 변경사항',
                              description:
                                '이미지 URL 교체 화면에 저장하지 않은 수정 내용이 있습니다. 저장하지 않고 업로드 이미지 관리로 이동하시겠습니까?',
                              confirmLabel: '이동하기',
                              danger: true,
                              onConfirm: () => {
                                setIsDirty(false);
                                setAssetsSubTab('uploads');
                              },
                            });
                            return;
                          }
                          setAssetsSubTab('uploads');
                        }}
                        className={`rounded-xs px-3.5 py-1.5 text-xs font-semibold transition-colors ${
                          assetsSubTab === 'uploads'
                            ? 'bg-[#713D16] text-[#F8EEDD] dark:bg-[#AC7D55] dark:text-[#1A100C]'
                            : 'text-[#302019] hover:bg-[#FBF5EA] dark:text-[#DCC3A3] dark:hover:bg-[#241711]'
                        }`}
                      >
                        통합 미디어 보관함 (R2)
                      </button>
                    </div>

                    {assetsSubTab === 'registry' ? (
                      <AdminAssetsSection
                        assetOverrides={bundle.assetOverrides}
                        onSaveOverrides={async (overrides) => {
                          await firestoreService.savePublicConfig(
                            'assets_registry',
                            {overrides},
                            '이미지 에셋 URL 레지스트리 갱신'
                          );
                          await refreshAllAndPublic();
                        }}
                        onToast={pushToast}
                        onDirtyChange={setIsDirty}
                      />
                    ) : (
                      <AdminUploadsSection
                        onToast={pushToast}
                        onRequestConfirm={setConfirmDialog}
                      />
                    )}
                  </div>
                )}

                {activeTab === 'settings' && (
                  <AdminSettingsSection
                    brand={bundle.brand}
                    environment={bundle.environment}
                    siteSettings={bundle.siteSettings}
                    onSaveAllSettings={async (nextBrand, nextEnv, nextSettings) => {
                      await firestoreService.savePublicConfig(
                        'brand',
                        nextBrand as unknown as Record<string, unknown>,
                        '브랜드·로고·소개 설정'
                      );
                      await firestoreService.savePublicConfig(
                        'environment',
                        nextEnv as unknown as Record<string, unknown>,
                        '카페 기본 시간대/계절/효과'
                      );
                      await firestoreService.savePublicConfig(
                        'site_settings',
                        nextSettings as unknown as Record<string, unknown>,
                        '사이트 메뉴/점검/기능 설정'
                      );
                      await refreshAllAndPublic();
                    }}
                    onToast={pushToast}
                    onDirtyChange={setIsDirty}
                  />
                )}

                {activeTab === 'backup' && (
                  <AdminBackupSection
                    brand={bundle.brand}
                    environment={bundle.environment}
                    siteSettings={bundle.siteSettings}
                    assetOverrides={bundle.assetOverrides}
                    works={bundle.works}
                    roasting={bundle.roasting}
                    notes={bundle.notes}
                    receipts={bundle.receipts}
                    notices={bundle.notices}
                    radioTracks={bundle.radioTracks}
                    pixelCollection={bundle.pixelCollection}
                    cafeDecor={bundle.cafeDecor}
                    onReload={refreshAllAndPublic}
                    onToast={pushToast}
                    onRequestConfirm={setConfirmDialog}
                  />
                )}
              </>
            )}
          </div>
          </MediaUsageProvider>
        </main>
      </div>

      {/* Confirmation Modal (replaces window.confirm cleanly) */}
      {confirmDialog && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#1A100C]/75 p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-md rounded-sm border-2 border-[#713D16] bg-[#FBF5EA] p-6 text-[#302019] shadow-2xl dark:border-[#AC7D55] dark:bg-[#241711] dark:text-[#F8EEDD]">
            <h3 className="text-base font-bold">{confirmDialog.title}</h3>
            <p className="mt-2 text-sm leading-relaxed opacity-85">
              {confirmDialog.description}
            </p>
            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setConfirmDialog(null)}
                className="rounded-sm border border-[#DCC3A3] px-4 py-2 text-xs font-semibold dark:border-[#4A3226]"
              >
                취소
              </button>
              <button
                type="button"
                onClick={async () => {
                  const fn = confirmDialog.onConfirm;
                  setConfirmDialog(null);
                  await fn();
                }}
                className={`rounded-sm px-4 py-2 text-xs font-semibold text-[#F8EEDD] ${
                  confirmDialog.danger
                    ? 'bg-[#8C2B22] hover:bg-[#701F18]'
                    : 'bg-[#713D16] hover:bg-[#5B3010]'
                }`}
              >
                {confirmDialog.confirmLabel}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Toast Stack */}
      {toasts.length > 0 && (
        <div className="fixed bottom-4 right-4 z-50 flex max-w-sm flex-col gap-2">
          {toasts.map((t) => (
            <div
              key={t.id}
              className={`flex items-center gap-2 rounded-sm border px-4 py-3 text-xs font-semibold shadow-xl ${
                t.kind === 'error'
                  ? 'border-[#8C2B22] bg-[#7A1F18] text-[#F8EEDD]'
                  : t.kind === 'success'
                    ? 'border-[#566B50] bg-[#364732] text-[#F8EEDD]'
                    : 'border-[#AC7D55] bg-[#302019] text-[#F8EEDD]'
              }`}
            >
              {t.kind === 'success' ? (
                <CheckCircle2 className="h-4 w-4 shrink-0" />
              ) : (
                <AlertCircle className="h-4 w-4 shrink-0" />
              )}
              <span>{t.text}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
