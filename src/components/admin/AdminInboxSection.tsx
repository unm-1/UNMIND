import React, {useCallback, useEffect, useMemo, useState} from 'react';
import {
  Archive,
  BookOpen,
  Check,
  CheckSquare,
  Download,
  HardDrive,
  Image as ImageIcon,
  Inbox,
  Loader2,
  MailOpen,
  Maximize2,
  MessageSquareReply,
  RefreshCw,
  Search,
  Shield,
  Square,
  Star,
  Trash2,
  X,
} from 'lucide-react';
import type {DocumentData, QueryDocumentSnapshot} from 'firebase/firestore';
import {
  copyFanartToPublicStorage,
  deleteLettersAndFanart,
  deleteSingleFanartAttachment,
  fetchFanartImageBlob,
  fetchFanartStats,
  formatStorageBytes,
  reconcileFanartUsage,
  type FanartStorageStats,
} from '../../services/fanartService';
import {firestoreService, makeSafeDocId} from '../../services/firestoreService';
import {SafeMarkdown} from '../common/SafeMarkdown';
import type {
  AdminLetterItem,
  LetterAttachment,
  LetterPolicyConfig,
  LetterStatus,
  ScrapbookImportDraft,
} from '../../types/cafe';
import {
  formatKoreanDateTime,
  formatSafeErrorMessage,
  type ConfirmDialogState,
  type ToastKind,
} from './AdminHelpers';

type InboxFolder = 'all' | 'unread' | 'fanart' | 'starred' | 'archived' | 'trash';

interface AdminInboxSectionProps {
  letterPolicy: LetterPolicyConfig;
  lettersEnabled: boolean;
  onSaveLetterPolicy: (nextPolicy: LetterPolicyConfig, lettersEnabled: boolean) => Promise<void>;
  onImportFanartToScrapbook?: (draft: ScrapbookImportDraft) => void;
  guestbookCount?: number;
  onNoticePublished?: () => Promise<void>;
  onRefreshDashboardCounts: () => Promise<void>;
  onToast: (kind: ToastKind, text: string) => void;
  onRequestConfirm: (dialog: ConfirmDialogState) => void;
  onDirtyChange: (dirty: boolean) => void;
}

const FOLDER_TABS: Array<{id: InboxFolder; label: string; icon: React.ReactNode}> = [
  {id: 'all', label: '전체 수신함', icon: <Inbox className="h-3.5 w-3.5" />},
  {id: 'unread', label: '안 읽음', icon: <MailOpen className="h-3.5 w-3.5" />},
  {id: 'fanart', label: '팬아트 첨부', icon: <ImageIcon className="h-3.5 w-3.5" />},
  {id: 'starred', label: '즐겨찾기', icon: <Star className="h-3.5 w-3.5" />},
  {id: 'archived', label: '보관함', icon: <Archive className="h-3.5 w-3.5" />},
  {id: 'trash', label: '휴지통', icon: <Trash2 className="h-3.5 w-3.5" />},
];

interface FanartThumbProps {
  attachment: LetterAttachment;
  onOpen: (att: LetterAttachment, objectUrl: string) => void;
  onDownload: (att: LetterAttachment) => void;
  onDelete: (att: LetterAttachment) => void;
  onSendToScrapbook?: (att: LetterAttachment) => void;
}

const FanartAttachmentThumb: React.FC<FanartThumbProps> = ({
  attachment,
  onOpen,
  onDownload,
  onDelete,
  onSendToScrapbook,
}) => {
  const [objectUrl, setObjectUrl] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    let createdUrl: string | null = null;
    setLoading(true);
    setError(null);
    fetchFanartImageBlob(attachment.key)
      .then((blob) => {
        if (!active) return;
        createdUrl = URL.createObjectURL(blob);
        setObjectUrl(createdUrl);
      })
      .catch((err) => {
        if (!active) return;
        setError(err instanceof Error ? err.message : '불러오기 실패');
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
      if (createdUrl) URL.revokeObjectURL(createdUrl);
    };
  }, [attachment.key]);

  return (
    <div className="overflow-hidden rounded-sm border border-[#DCC3A3] bg-[#F3E6D0] dark:border-[#4A3226] dark:bg-[#241711]">
      <div className="relative flex h-28 w-full items-center justify-center bg-[#EFE3CE] dark:bg-[#140C09]">
        {loading ? (
          <Loader2 className="h-4 w-4 animate-spin text-[#713D16] dark:text-[#AC7D55]" />
        ) : error ? (
          <span className="px-2 text-center text-[10px] text-[#8C2B22] dark:text-[#F4ACA4]">
            {error}
          </span>
        ) : objectUrl ? (
          <button
            type="button"
            onClick={() => onOpen(attachment, objectUrl)}
            className="group relative h-full w-full focus:outline-none"
            title="클릭하여 원본 크기로 확대"
          >
            <img
              src={objectUrl}
              alt={attachment.name}
              className="h-full w-full object-cover transition-transform duration-150 group-hover:scale-[1.03]"
            />
            <span className="pointer-events-none absolute right-1 top-1 inline-flex items-center justify-center rounded-xs bg-[#1A100C]/75 p-1 text-[#F8EEDD] opacity-0 transition-opacity group-hover:opacity-100">
              <Maximize2 className="h-3 w-3" />
            </span>
          </button>
        ) : null}
      </div>

      <div className="flex items-center justify-between gap-1.5 px-2 py-1.5 text-[10px]">
        <div className="min-w-0">
          <p className="truncate font-semibold text-[#302019] dark:text-[#F8EEDD]" title={attachment.name}>
            {attachment.name}
          </p>
          <p className="font-mono-tabular text-[#713D16]/80 dark:text-[#AC7D55]">
            {formatStorageBytes(attachment.size)}
          </p>
        </div>
        <div className="flex shrink-0 items-center gap-0.5">
          {onSendToScrapbook && (
            <button
              type="button"
              onClick={() => onSendToScrapbook(attachment)}
              title="SCRAPBOOK 게시글로 가져오기 (공개 동의 확인 후 복사)"
              aria-label={`${attachment.name} SCRAPBOOK으로 가져오기`}
              className="rounded-xs border border-[#566B50]/60 bg-[#566B50]/10 p-1 text-[#3F5739] hover:bg-[#566B50] hover:text-[#F8EEDD] dark:text-[#96B78B]"
            >
              <BookOpen className="h-3 w-3" />
            </button>
          )}
          <button
            type="button"
            onClick={() => onDownload(attachment)}
            title="원본 다운로드"
            aria-label={`${attachment.name} 원본 다운로드`}
            className="rounded-xs border border-[#DCC3A3] p-1 text-[#302019]/80 hover:border-[#713D16] hover:text-[#713D16] dark:border-[#4A3226] dark:text-[#DCC3A3]"
          >
            <Download className="h-3 w-3" />
          </button>
          <button
            type="button"
            onClick={() => onDelete(attachment)}
            title="이미지 삭제"
            aria-label={`${attachment.name} 삭제`}
            className="rounded-xs border border-[#DCC3A3] p-1 text-[#8C2B22] hover:border-[#8C2B22] dark:border-[#4A3226] dark:text-[#F4ACA4]"
          >
            <Trash2 className="h-3 w-3" />
          </button>
        </div>
      </div>
    </div>
  );
};

export const AdminInboxSection: React.FC<AdminInboxSectionProps> = ({
  letterPolicy,
  lettersEnabled,
  onSaveLetterPolicy,
  onImportFanartToScrapbook,
  guestbookCount = 0,
  onNoticePublished,
  onRefreshDashboardCounts,
  onToast,
  onRequestConfirm,
  onDirtyChange,
}) => {
  const [folder, setFolder] = useState<InboxFolder>('all');
  const [items, setItems] = useState<AdminLetterItem[]>([]);
  const [cursorDoc, setCursorDoc] = useState<QueryDocumentSnapshot<DocumentData> | null>(null);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');
  const [sortOrder, setSortOrder] = useState<'newest' | 'oldest'>('newest');
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [showPolicyPanel, setShowPolicyPanel] = useState(false);

  const [policyDraft, setPolicyDraft] = useState<LetterPolicyConfig>({
    ...letterPolicy,
    allowAttachments: letterPolicy.allowAttachments !== false,
    fanartQuotaMb: letterPolicy.fanartQuotaMb ?? 2048,
  });
  const [lettersEnabledDraft, setLettersEnabledDraft] = useState<boolean>(lettersEnabled);
  const [savingPolicy, setSavingPolicy] = useState(false);
  const [purgingLogs, setPurgingLogs] = useState(false);
  const [fanartStats, setFanartStats] = useState<FanartStorageStats | null>(null);
  const [loadingStats, setLoadingStats] = useState(false);
  const [reconcilingStats, setReconcilingStats] = useState(false);
  const [lightbox, setLightbox] = useState<{
    letterId: string;
    attachment: LetterAttachment;
    objectUrl: string;
  } | null>(null);
  const [scrapbookModal, setScrapbookModal] = useState<{
    attachment: LetterAttachment;
    consentChecked: boolean;
    setAsThumbnail: boolean;
    copying: boolean;
  } | null>(null);
  const [guestbookModal, setGuestbookModal] = useState<{
    letterId: string;
    wasUnread: boolean;
    title: string;
    authorName: string;
    content: string;
    adminReply: string;
    publishedAt: string;
    isPublic: boolean;
    consentChecked: boolean;
    saving: boolean;
  } | null>(null);

  const [apiStatus, setApiStatus] = useState<{
    checked: boolean;
    configured: boolean;
    acceptingLetters: boolean;
    fanartConfigured: boolean;
    allowAttachments: boolean;
  }>({
    checked: false,
    configured: false,
    acceptingLetters: false,
    fanartConfigured: false,
    allowAttachments: false,
  });

  const refreshApiStatus = useCallback(async () => {
    try {
      const res = await fetch('/api/letters', {method: 'GET', headers: {Accept: 'application/json'}});
      if (!res.ok) {
        setApiStatus({
          checked: true,
          configured: false,
          acceptingLetters: false,
          fanartConfigured: false,
          allowAttachments: false,
        });
        return;
      }
      const data = (await res.json()) as {
        configured?: boolean;
        acceptingLetters?: boolean;
        fanartConfigured?: boolean;
        allowAttachments?: boolean;
      };
      setApiStatus({
        checked: true,
        configured: Boolean(data.configured),
        acceptingLetters: Boolean(data.acceptingLetters),
        fanartConfigured: Boolean(data.fanartConfigured),
        allowAttachments: Boolean(data.allowAttachments),
      });
    } catch {
      setApiStatus({
        checked: true,
        configured: false,
        acceptingLetters: false,
        fanartConfigured: false,
        allowAttachments: false,
      });
    }
  }, []);

  const refreshFanartStats = useCallback(async () => {
    setLoadingStats(true);
    try {
      const stats = await fetchFanartStats();
      setFanartStats(stats);
    } catch {
      setFanartStats(null);
    } finally {
      setLoadingStats(false);
    }
  }, []);

  useEffect(() => {
    void refreshApiStatus();
    void refreshFanartStats();
  }, [refreshApiStatus, refreshFanartStats]);

  useEffect(() => {
    setPolicyDraft({
      ...letterPolicy,
      allowAttachments: letterPolicy.allowAttachments !== false,
      fanartQuotaMb: letterPolicy.fanartQuotaMb ?? 2048,
    });
  }, [letterPolicy]);

  useEffect(() => {
    setLettersEnabledDraft(lettersEnabled);
  }, [lettersEnabled]);

  useEffect(() => {
    if (!lightbox) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setLightbox(null);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [lightbox]);

  const loadFolder = useCallback(
    async (
      targetFolder: InboxFolder,
      append: boolean,
      cursor?: QueryDocumentSnapshot<DocumentData> | null
    ) => {
      setLoading(true);
      try {
        const res = await firestoreService.listLettersPage({
          folder: targetFolder,
          pageSize: 20,
          cursorDoc: append ? cursor : null,
        });
        setItems((prev) => (append ? [...prev, ...res.items] : res.items));
        setCursorDoc(res.lastDoc);
        setHasMore(res.hasMore);
        if (!append) setSelectedIds([]);
      } catch (err) {
        onToast('error', `쪽지 목록을 불러오지 못했습니다: ${formatSafeErrorMessage(err)}`);
      } finally {
        setLoading(false);
      }
    },
    [onToast]
  );

  useEffect(() => {
    void loadFolder(folder, false);
  }, [folder, loadFolder]);

  const filteredItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const matched = q
      ? items.filter(
          (item) =>
            item.nickname.toLowerCase().includes(q) ||
            item.topic.toLowerCase().includes(q) ||
            item.message.toLowerCase().includes(q) ||
            (item.attachments ?? []).some((a) => a.name.toLowerCase().includes(q))
        )
      : items;
    return sortOrder === 'newest'
      ? [...matched].sort((a, b) => b.createdAtMs - a.createdAtMs)
      : [...matched].sort((a, b) => a.createdAtMs - b.createdAtMs);
  }, [items, searchQuery, sortOrder]);

  const allSelected =
    filteredItems.length > 0 && filteredItems.every((it) => selectedIds.includes(it.id));

  const toggleSelectAll = () => {
    if (allSelected) {
      setSelectedIds([]);
    } else {
      setSelectedIds(filteredItems.map((it) => it.id));
    }
  };

  const toggleSelectOne = (id: string) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const handleBulkPatch = async (
    ids: string[],
    patch: {status?: LetterStatus; isStarred?: boolean},
    label: string
  ) => {
    if (ids.length === 0) return;
    try {
      await firestoreService.updateLettersBulk(ids, patch);
      onToast('success', `${ids.length}건 ${label} 처리 완료`);
      setSelectedIds([]);
      await Promise.all([loadFolder(folder, false), onRefreshDashboardCounts()]);
    } catch (err) {
      onToast('error', `변경 실패: ${formatSafeErrorMessage(err)}`);
    }
  };

  const handlePermanentDelete = (ids: string[]) => {
    if (ids.length === 0) return;
    const selectedLetters = items.filter((it) => ids.includes(it.id));
    const attachedCount = selectedLetters.reduce(
      (sum, it) => sum + (it.attachments?.length ?? 0),
      0
    );

    onRequestConfirm({
      title: '익명 쪽지 영구 삭제',
      description:
        attachedCount > 0
          ? `선택한 ${ids.length}건의 쪽지와 연결된 팬아트 이미지 ${attachedCount}장을 영구 삭제하시겠습니까? 삭제 후 복구할 수 없습니다.`
          : `선택한 ${ids.length}건의 쪽지를 영구 삭제하시겠습니까? 삭제 후 복구할 수 없습니다.`,
      confirmLabel: '영구 삭제',
      danger: true,
      onConfirm: async () => {
        try {
          if (attachedCount > 0 || fanartStats?.configured) {
            const res = await deleteLettersAndFanart(ids);
            onToast(
              'success',
              res.deletedFiles > 0
                ? `쪽지 ${res.deletedLetters}건과 첨부 이미지 ${res.deletedFiles}장을 영구 삭제했습니다.`
                : `${ids.length}건의 쪽지를 영구 삭제했습니다.`
            );
          } else {
            await firestoreService.deleteLettersPermanently(ids);
            onToast('success', `${ids.length}건의 쪽지를 영구 삭제했습니다.`);
          }
          setSelectedIds([]);
          await Promise.all([
            loadFolder(folder, false),
            onRefreshDashboardCounts(),
            refreshFanartStats(),
          ]);
        } catch (err) {
          onToast('error', `영구 삭제 실패: ${formatSafeErrorMessage(err)}`);
        }
      },
    });
  };

  const handleDownloadAttachment = async (att: LetterAttachment) => {
    try {
      const blob = await fetchFanartImageBlob(att.key, {download: true, filename: att.name});
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = att.name;
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (err) {
      onToast('error', `원본 다운로드 실패: ${formatSafeErrorMessage(err)}`);
    }
  };

  const handleDeleteSingleAttachment = (letterId: string, att: LetterAttachment) => {
    onRequestConfirm({
      title: '첨부 팬아트 이미지 삭제',
      description: `"${att.name}" 이미지를 R2에서 영구 삭제합니다. 쪽지 본문은 그대로 유지됩니다.`,
      confirmLabel: '이미지 삭제',
      danger: true,
      onConfirm: async () => {
        try {
          await deleteSingleFanartAttachment(letterId, att.key);
          if (lightbox?.attachment.key === att.key) {
            setLightbox(null);
          }
          onToast('success', `첨부 이미지 "${att.name}"을(를) 삭제했습니다.`);
          await Promise.all([loadFolder(folder, false), refreshFanartStats()]);
        } catch (err) {
          onToast('error', `이미지 삭제 실패: ${formatSafeErrorMessage(err)}`);
        }
      },
    });
  };

  const handleReconcileStats = async () => {
    setReconcilingStats(true);
    try {
      await reconcileFanartUsage();
      await refreshFanartStats();
      onToast('success', 'R2 팬아트 저장 용량을 재계산하고 동기화했습니다.');
    } catch (err) {
      onToast('error', `용량 재계산 실패: ${formatSafeErrorMessage(err)}`);
    } finally {
      setReconcilingStats(false);
    }
  };

  const handleSavePolicySubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingPolicy(true);
    try {
      await onSaveLetterPolicy(policyDraft, lettersEnabledDraft);
      await Promise.all([refreshApiStatus(), refreshFanartStats()]);
      onDirtyChange(false);
      onToast('success', '익명 쪽지 수신·이미지 첨부 및 스팸 방지 설정이 저장되었습니다.');
    } catch (err) {
      onToast('error', `설정 저장 실패: ${formatSafeErrorMessage(err)}`);
    } finally {
      setSavingPolicy(false);
    }
  };

  const handlePurgeRateLimits = async () => {
    setPurgingLogs(true);
    try {
      const removed = await firestoreService.purgeExpiredRateLimitLogs();
      onToast(
        'info',
        removed > 0
          ? `만료된 스팸 제한 로그 ${removed}건을 정리했습니다.`
          : '정리할 만료 제한 로그가 없습니다.'
      );
    } catch (err) {
      onToast('error', `로그 정리 실패: ${formatSafeErrorMessage(err)}`);
    } finally {
      setPurgingLogs(false);
    }
  };

  const fanartUsedPct =
    fanartStats && fanartStats.quotaBytes > 0
      ? Math.min(100, Math.round((fanartStats.totalBytes / fanartStats.quotaBytes) * 100))
      : 0;
  const accountTotalBytes = fanartStats
    ? fanartStats.totalBytes + (fanartStats.uploadsBytes ?? 0)
    : 0;
  const accountUsedPct =
    fanartStats && fanartStats.accountBudgetBytes > 0
      ? Math.min(100, Math.round((accountTotalBytes / fanartStats.accountBudgetBytes) * 100))
      : 0;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#DCC3A3] pb-4 dark:border-[#4A3226]">
        <div>
          <p className="font-pixel text-xs font-semibold text-[#713D16] dark:text-[#AC7D55]">
            ANONYMOUS INBOX · LETTER BOX
          </p>
          <h2 className="mt-1 text-xl font-bold text-[#302019] dark:text-[#F8EEDD]">
            익명 쪽지 수신함 및 팬아트 보관함
          </h2>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setShowPolicyPanel((p) => !p)}
            className={`inline-flex items-center gap-1.5 rounded-sm border px-3 py-2 text-xs font-semibold ${
              showPolicyPanel
                ? 'border-[#713D16] bg-[#713D16] text-[#F8EEDD] dark:border-[#AC7D55] dark:bg-[#AC7D55] dark:text-[#1A100C]'
                : 'border-[#DCC3A3] bg-[#F8EEDD] text-[#302019] dark:border-[#4A3226] dark:bg-[#1B110C] dark:text-[#F8EEDD]'
            }`}
          >
            <Shield className="h-3.5 w-3.5" />
            <span>수신 · 첨부 ON/OFF · 제한 설정</span>
          </button>

          <button
            type="button"
            onClick={() => {
              void loadFolder(folder, false);
              void refreshFanartStats();
            }}
            className="inline-flex items-center gap-1.5 rounded-sm border border-[#DCC3A3] bg-[#F8EEDD] px-3 py-2 text-xs font-medium text-[#302019] hover:border-[#713D16] dark:border-[#4A3226] dark:bg-[#1B110C] dark:text-[#DCC3A3]"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>새로고침</span>
          </button>
        </div>
      </div>

      {/* API Status & R2 Storage Usage Monitoring */}
      <div className="grid grid-cols-1 gap-3 lg:grid-cols-12">
        <div className="rounded-sm border border-[#AC7D55] bg-[#F3E6D0] px-4 py-3 text-xs leading-relaxed text-[#302019] lg:col-span-6 dark:border-[#6A4835] dark:bg-[#1B110C] dark:text-[#DCC3A3]">
          {!apiStatus.checked
            ? 'Cloudflare Pages 서버 API(/api/letters) 연결 상태를 확인하는 중입니다...'
            : !apiStatus.configured
              ? 'Cloudflare Pages Secrets 설정이 완료되기 전까지 방문자 공개 전송은 안전하게 비활성화됩니다.'
              : apiStatus.acceptingLetters && lettersEnabled && letterPolicy.acceptingLetters
                ? `공개 수신 중 · 팬아트 첨부 ${
                    !apiStatus.fanartConfigured
                      ? '비활성 (FANART 버킷 미연결)'
                      : letterPolicy.allowAttachments === false
                        ? 'OFF (관리자 비활성화)'
                        : apiStatus.allowAttachments
                          ? 'ON (unmind-fanart 비공개 버킷 연결됨)'
                          : '일시 중지 (저장 한도 도달)'
                  }`
                : '보안 키 연결 확인됨 · 현재 공개 수신은 비활성화(OFF) 상태입니다.'}
        </div>

        <div className="rounded-sm border border-[#DCC3A3] bg-[#FBF5EA] px-4 py-3 text-xs lg:col-span-6 dark:border-[#4A3226] dark:bg-[#241711]">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 font-semibold text-[#713D16] dark:text-[#F5DFA4]">
              <HardDrive className="h-3.5 w-3.5" />
              <span>R2 팬아트 저장 용량</span>
            </span>
            <button
              type="button"
              disabled={reconcilingStats || loadingStats || !fanartStats?.configured}
              onClick={handleReconcileStats}
              className="rounded-xs border border-[#DCC3A3] bg-[#F8EEDD] px-2 py-0.5 text-[10px] font-semibold hover:border-[#713D16] disabled:opacity-45 dark:border-[#4A3226] dark:bg-[#1B110C]"
            >
              {reconcilingStats ? '재계산 중...' : '용량 재계산'}
            </button>
          </div>

          {!fanartStats ? (
            <p className="mt-1.5 text-[11px] opacity-70">
              {loadingStats ? '용량 정보를 불러오는 중...' : '저장소 상태 정보를 확인할 수 없습니다.'}
            </p>
          ) : !fanartStats.configured ? (
            <p className="mt-1.5 text-[11px] text-[#8C2B22] dark:text-[#F4ACA4]">
              Cloudflare Pages에 `FANART` → `unmind-fanart` R2 바인딩이 아직 설정되지 않았습니다.
            </p>
          ) : (
            <div className="mt-2 space-y-2 text-[11px]">
              <div>
                <div className="flex items-center justify-between font-mono-tabular">
                  <span>
                    팬아트 {fanartStats.totalFiles}개 · {formatStorageBytes(fanartStats.totalBytes)}
                  </span>
                  <span className="opacity-80">
                    한도 {formatStorageBytes(fanartStats.quotaBytes)} ({fanartUsedPct}%)
                  </span>
                </div>
                <div className="mt-1 h-1.5 w-full overflow-hidden rounded-xs bg-[#DCC3A3] dark:bg-[#3A251B]">
                  <div
                    className={`h-full transition-all ${
                      fanartUsedPct >= 95
                        ? 'bg-[#8C2B22]'
                        : fanartUsedPct >= 80
                          ? 'bg-[#B47A1F]'
                          : 'bg-[#566B50]'
                    }`}
                    style={{width: `${fanartUsedPct}%`}}
                  />
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 text-[10px] opacity-80">
                <span>
                  {fanartStats.uploadsBound
                    ? `계정 합산(fanart + uploads): ${formatStorageBytes(accountTotalBytes)} / 8 GB (${accountUsedPct}%)`
                    : '전체 기준: 8 GB (unmind-uploads 미바인딩 시 팬아트 한도 기준 관리)'}
                </span>
                {fanartStats.truncated && <span>일부 집계됨</span>}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Policy Panel */}
      {showPolicyPanel && (
        <form
          onSubmit={handleSavePolicySubmit}
          className="space-y-4 rounded-sm border border-[#AC7D55] bg-[#F3E6D0] p-5 dark:border-[#6A4835] dark:bg-[#1B110C]"
        >
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#DCC3A3] pb-3 dark:border-[#4A3226]">
            <div>
              <h3 className="text-sm font-bold text-[#302019] dark:text-[#F8EEDD]">
                익명 쪽지 수신 · 팬아트 첨부 및 스팸 방어 정책
              </h3>
              <p className="mt-0.5 text-xs text-[#302019]/75 dark:text-[#DCC3A3]/75">
                Cloudflare Pages 서버 API(/api/letters)가 아래 설정과 저장 용량 한도를 실시간으로 검증합니다.
              </p>
            </div>
            <button
              type="button"
              disabled={purgingLogs}
              onClick={handlePurgeRateLimits}
              className="rounded-sm border border-[#713D16] px-3 py-1.5 text-xs font-semibold text-[#713D16] hover:bg-[#F8EEDD] dark:border-[#AC7D55] dark:text-[#DCC3A3]"
            >
              {purgingLogs ? '정리 중...' : '만료 제한 로그 수동 정리'}
            </button>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <label className="flex items-center gap-2 rounded-sm border border-[#DCC3A3] bg-[#F8EEDD] p-3 text-xs font-semibold text-[#302019] dark:border-[#4A3226] dark:bg-[#241711] dark:text-[#F8EEDD]">
              <input
                type="checkbox"
                checked={lettersEnabledDraft && policyDraft.acceptingLetters}
                onChange={(e) => {
                  const val = e.target.checked;
                  setLettersEnabledDraft(val);
                  setPolicyDraft({...policyDraft, acceptingLetters: val});
                  onDirtyChange(true);
                }}
                className="accent-[#713D16]"
              />
              <span>익명 쪽지 공개 수신 활성화</span>
            </label>

            <label className="flex items-center gap-2 rounded-sm border border-[#DCC3A3] bg-[#F8EEDD] p-3 text-xs font-semibold text-[#302019] dark:border-[#4A3226] dark:bg-[#241711] dark:text-[#F8EEDD]">
              <input
                type="checkbox"
                checked={policyDraft.allowAttachments !== false}
                onChange={(e) => {
                  setPolicyDraft({...policyDraft, allowAttachments: e.target.checked});
                  onDirtyChange(true);
                }}
                className="accent-[#713D16]"
              />
              <span>팬아트 이미지 첨부 허용 (ON/OFF)</span>
            </label>

            <div>
              <label className="block text-xs font-semibold text-[#302019] dark:text-[#DCC3A3]">
                팬아트 저장 한도 (MB, 계정 기준 8GB)
              </label>
              <input
                type="number"
                min={50}
                max={8192}
                value={policyDraft.fanartQuotaMb ?? 2048}
                onChange={(e) => {
                  setPolicyDraft({...policyDraft, fanartQuotaMb: Number(e.target.value)});
                  onDirtyChange(true);
                }}
                className="mt-1 w-full rounded-sm border border-[#DCC3A3] bg-[#F8EEDD] px-3 py-2 font-mono-tabular text-xs dark:border-[#4A3226] dark:bg-[#241711]"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#302019] dark:text-[#DCC3A3]">
                재전송 최소 간격 (초)
              </label>
              <input
                type="number"
                min={5}
                max={86400}
                value={policyDraft.intervalSeconds}
                onChange={(e) => {
                  setPolicyDraft({...policyDraft, intervalSeconds: Number(e.target.value)});
                  onDirtyChange(true);
                }}
                className="mt-1 w-full rounded-sm border border-[#DCC3A3] bg-[#F8EEDD] px-3 py-2 font-mono-tabular text-xs dark:border-[#4A3226] dark:bg-[#241711]"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#302019] dark:text-[#DCC3A3]">
                방문자 1일 최대 전송 (건)
              </label>
              <input
                type="number"
                min={1}
                max={100}
                value={policyDraft.dailyPerIpLimit}
                onChange={(e) => {
                  setPolicyDraft({...policyDraft, dailyPerIpLimit: Number(e.target.value)});
                  onDirtyChange(true);
                }}
                className="mt-1 w-full rounded-sm border border-[#DCC3A3] bg-[#F8EEDD] px-3 py-2 font-mono-tabular text-xs dark:border-[#4A3226] dark:bg-[#241711]"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#302019] dark:text-[#DCC3A3]">
                전체 사이트 일일 상한 (건)
              </label>
              <input
                type="number"
                min={1}
                max={10000}
                value={policyDraft.dailyGlobalLimit}
                onChange={(e) => {
                  setPolicyDraft({...policyDraft, dailyGlobalLimit: Number(e.target.value)});
                  onDirtyChange(true);
                }}
                className="mt-1 w-full rounded-sm border border-[#DCC3A3] bg-[#F8EEDD] px-3 py-2 font-mono-tabular text-xs dark:border-[#4A3226] dark:bg-[#241711]"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#302019] dark:text-[#DCC3A3]">
                전송 제한 로그 보관일 (1~30일)
              </label>
              <input
                type="number"
                min={1}
                max={30}
                value={policyDraft.retentionDays}
                onChange={(e) => {
                  setPolicyDraft({...policyDraft, retentionDays: Number(e.target.value)});
                  onDirtyChange(true);
                }}
                className="mt-1 w-full rounded-sm border border-[#DCC3A3] bg-[#F8EEDD] px-3 py-2 font-mono-tabular text-xs dark:border-[#4A3226] dark:bg-[#241711]"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-[#302019] dark:text-[#DCC3A3]">
              방문자 금지/주의 안내 문구 (우편함 상단 표시)
            </label>
            <textarea
              rows={2}
              maxLength={600}
              value={policyDraft.forbiddenNotice}
              onChange={(e) => {
                setPolicyDraft({...policyDraft, forbiddenNotice: e.target.value});
                onDirtyChange(true);
              }}
              className="mt-1 w-full rounded-sm border border-[#DCC3A3] bg-[#F8EEDD] p-2.5 text-xs dark:border-[#4A3226] dark:bg-[#241711]"
            />
          </div>

          <div className="flex justify-end">
            <button
              type="submit"
              disabled={savingPolicy}
              className="rounded-sm bg-[#713D16] px-4 py-2 text-xs font-semibold text-[#F8EEDD] hover:bg-[#5B3010] disabled:opacity-50 dark:bg-[#AC7D55] dark:text-[#1A100C]"
            >
              {savingPolicy ? '저장 중...' : '정책 저장'}
            </button>
          </div>
        </form>
      )}

      {/* Folder Filter & Search Toolbar */}
      <div className="flex flex-col justify-between gap-3 lg:flex-row lg:items-center">
        <div className="flex flex-wrap items-center gap-1 rounded-sm border border-[#DCC3A3] bg-[#F3E6D0] p-1 dark:border-[#4A3226] dark:bg-[#1B110C]">
          {FOLDER_TABS.map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setFolder(t.id)}
              className={`inline-flex items-center gap-1.5 rounded-xs px-3 py-1.5 text-xs font-semibold transition-colors ${
                folder === t.id
                  ? 'bg-[#713D16] text-[#F8EEDD] dark:bg-[#AC7D55] dark:text-[#1A100C]'
                  : 'text-[#302019]/80 hover:text-[#302019] dark:text-[#DCC3A3]'
              }`}
            >
              {t.icon}
              <span>{t.label}</span>
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative flex-1 sm:w-56 sm:flex-none">
            <Search className="pointer-events-none absolute left-2.5 top-2.5 h-3.5 w-3.5 text-[#713D16]" />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="별칭·내용·파일명 검색"
              className="w-full rounded-sm border border-[#DCC3A3] bg-[#F8EEDD] py-2 pl-8 pr-3 text-xs dark:border-[#4A3226] dark:bg-[#1B110C]"
            />
          </div>
          <select
            value={sortOrder}
            onChange={(e) => setSortOrder(e.target.value as 'newest' | 'oldest')}
            className="rounded-sm border border-[#DCC3A3] bg-[#F8EEDD] px-2.5 py-2 text-xs dark:border-[#4A3226] dark:bg-[#1B110C]"
          >
            <option value="newest">최신순</option>
            <option value="oldest">오래된순</option>
          </select>
        </div>
      </div>

      {/* Bulk Action Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-sm border border-[#DCC3A3] bg-[#F8EEDD] px-4 py-2.5 text-xs dark:border-[#4A3226] dark:bg-[#1B110C]">
        <button
          type="button"
          onClick={toggleSelectAll}
          className="inline-flex items-center gap-1.5 font-semibold text-[#302019] dark:text-[#F8EEDD]"
        >
          {allSelected ? (
            <CheckSquare className="h-4 w-4 text-[#713D16] dark:text-[#AC7D55]" />
          ) : (
            <Square className="h-4 w-4 text-[#713D16] dark:text-[#AC7D55]" />
          )}
          <span>
            전체 선택 ({selectedIds.length}/{filteredItems.length})
          </span>
        </button>

        {selectedIds.length > 0 && (
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => handleBulkPatch(selectedIds, {status: 'read'}, '읽음')}
              className="rounded-xs border border-[#DCC3A3] bg-[#FBF5EA] px-2.5 py-1 font-medium hover:border-[#713D16] dark:border-[#4A3226] dark:bg-[#241711]"
            >
              읽음 처리
            </button>
            <button
              type="button"
              onClick={() => handleBulkPatch(selectedIds, {status: 'unread'}, '안 읽음')}
              className="rounded-xs border border-[#DCC3A3] bg-[#FBF5EA] px-2.5 py-1 font-medium hover:border-[#713D16] dark:border-[#4A3226] dark:bg-[#241711]"
            >
              안 읽음
            </button>
            <button
              type="button"
              onClick={() => handleBulkPatch(selectedIds, {isStarred: true}, '즐겨찾기')}
              className="rounded-xs border border-[#DCC3A3] bg-[#FBF5EA] px-2.5 py-1 font-medium hover:border-[#713D16] dark:border-[#4A3226] dark:bg-[#241711]"
            >
              별표 추가
            </button>
            <button
              type="button"
              onClick={() => handleBulkPatch(selectedIds, {status: 'archived'}, '보관')}
              className="rounded-xs border border-[#DCC3A3] bg-[#FBF5EA] px-2.5 py-1 font-medium hover:border-[#713D16] dark:border-[#4A3226] dark:bg-[#241711]"
            >
              보관함 이동
            </button>
            {folder !== 'trash' ? (
              <button
                type="button"
                onClick={() => handleBulkPatch(selectedIds, {status: 'trash'}, '휴지통 이동')}
                className="rounded-xs border border-[#B4463C]/50 bg-[#B4463C]/10 px-2.5 py-1 font-medium text-[#8C2B22] dark:text-[#F4ACA4]"
              >
                휴지통으로
              </button>
            ) : (
              <button
                type="button"
                onClick={() => handlePermanentDelete(selectedIds)}
                className="rounded-xs bg-[#8C2B22] px-2.5 py-1 font-semibold text-[#F8EEDD]"
              >
                영구 삭제
              </button>
            )}
          </div>
        )}
      </div>

      {/* Letters List */}
      <div className="space-y-3">
        {loading && items.length === 0 ? (
          <div className="rounded-sm border border-[#DCC3A3] bg-[#F8EEDD] p-8 text-center text-xs text-[#713D16] dark:border-[#4A3226] dark:bg-[#1B110C] dark:text-[#DCC3A3]">
            쪽지함을 불러오는 중입니다...
          </div>
        ) : filteredItems.length === 0 ? (
          <div className="rounded-sm border border-[#DCC3A3] bg-[#F8EEDD] p-8 text-center text-xs text-[#713D16] dark:border-[#4A3226] dark:bg-[#1B110C] dark:text-[#DCC3A3]">
            {folder === 'fanart'
              ? '팬아트 이미지가 첨부된 쪽지가 아직 없습니다.'
              : '현재 폴더에 표시할 익명 쪽지가 없습니다.'}
          </div>
        ) : (
          filteredItems.map((letter) => {
            const isSelected = selectedIds.includes(letter.id);
            const isUnread = letter.status === 'unread';
            const attachments = letter.attachments ?? [];

            return (
              <article
                key={letter.id}
                className={`rounded-sm border p-4 transition-colors ${
                  isUnread
                    ? 'border-[#713D16] bg-[#FBF5EA] dark:border-[#AC7D55] dark:bg-[#2A1C15]'
                    : 'border-[#DCC3A3] bg-[#F8EEDD] dark:border-[#4A3226] dark:bg-[#1B110C]'
                }`}
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="flex min-w-0 flex-1 items-start gap-2.5">
                    <button
                      type="button"
                      onClick={() => toggleSelectOne(letter.id)}
                      aria-label="선택"
                      className="mt-0.5 shrink-0 text-[#713D16] dark:text-[#AC7D55]"
                    >
                      {isSelected ? (
                        <CheckSquare className="h-4 w-4" />
                      ) : (
                        <Square className="h-4 w-4" />
                      )}
                    </button>
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2 text-xs">
                        {isUnread && (
                          <span className="rounded-xs bg-[#713D16] px-1.5 py-0.5 font-pixel text-[10px] font-bold text-[#F8EEDD] dark:bg-[#AC7D55] dark:text-[#1A100C]">
                            NEW
                          </span>
                        )}
                        {attachments.length > 0 && (
                          <span className="inline-flex items-center gap-1 rounded-xs bg-[#566B50] px-1.5 py-0.5 font-pixel text-[10px] font-bold text-[#F8EEDD]">
                            <ImageIcon className="h-2.5 w-2.5" />
                            <span>팬아트 {attachments.length}</span>
                          </span>
                        )}
                        <span className="font-bold text-[#302019] dark:text-[#F8EEDD]">
                          {letter.nickname}
                        </span>
                        <span className="text-[#713D16] dark:text-[#AC7D55]">
                          · {letter.topic}
                        </span>
                        <span className="font-mono-tabular text-[11px] text-[#302019]/70 dark:text-[#DCC3A3]/70">
                          {formatKoreanDateTime(letter.createdAtMs)}
                        </span>
                      </div>

                      <div className="mt-2 text-sm text-[#302019] dark:text-[#F8EEDD]">
                        <SafeMarkdown content={letter.message} allowImages deferExternalImages />
                      </div>

                      {attachments.length > 0 && (
                        <div className="mt-3 grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
                          {attachments.map((att) => (
                            <FanartAttachmentThumb
                              key={att.key}
                              attachment={att}
                              onOpen={(target, url) =>
                                setLightbox({
                                  letterId: letter.id,
                                  attachment: target,
                                  objectUrl: url,
                                })
                              }
                              onDownload={handleDownloadAttachment}
                              onDelete={(target) => handleDeleteSingleAttachment(letter.id, target)}
                              onSendToScrapbook={
                                onImportFanartToScrapbook
                                  ? (target) =>
                                      setScrapbookModal({
                                        attachment: target,
                                        consentChecked: false,
                                        setAsThumbnail: true,
                                        copying: false,
                                      })
                                  : undefined
                              }
                            />
                          ))}
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Single-Item Actions */}
                  <div className="flex shrink-0 items-center gap-1">
                    <button
                      type="button"
                      onClick={() => {
                        const today = new Date().toISOString().slice(0, 10).replace(/-/g, '.');
                        setGuestbookModal({
                          letterId: letter.id,
                          wasUnread: isUnread,
                          title: (letter.topic || '방문자 쪽지').slice(0, 180),
                          authorName: (letter.nickname || '익명의 단골 손님').slice(0, 64),
                          content: (letter.message || '').slice(0, 4000),
                          adminReply: '',
                          publishedAt: today,
                          isPublic: true,
                          consentChecked: false,
                          saving: false,
                        });
                      }}
                      title="방문자 방명록으로 공개 및 답변 달기"
                      aria-label="방문자 방명록으로 공개 및 답변 달기"
                      className="inline-flex items-center gap-1 rounded-xs border border-[#566B50]/70 bg-[#566B50]/10 px-2 py-1.5 text-[11px] font-semibold text-[#3F5739] hover:bg-[#566B50] hover:text-[#F8EEDD] dark:border-[#96B78B]/50 dark:text-[#96B78B] dark:hover:bg-[#566B50] dark:hover:text-[#F8EEDD]"
                    >
                      <MessageSquareReply className="h-3.5 w-3.5" />
                      <span className="hidden sm:inline">방명록·답변</span>
                    </button>

                    <button
                      type="button"
                      onClick={() =>
                        handleBulkPatch(
                          [letter.id],
                          {isStarred: !letter.isStarred},
                          letter.isStarred ? '즐겨찾기 해제' : '즐겨찾기'
                        )
                      }
                      title={letter.isStarred ? '즐겨찾기 해제' : '즐겨찾기'}
                      className={`rounded-xs border p-1.5 ${
                        letter.isStarred
                          ? 'border-[#AC7D55] bg-[#AC7D55]/20 text-[#9A5A1A] dark:text-[#F5DFA4]'
                          : 'border-[#DCC3A3] text-[#302019]/60 dark:border-[#4A3226] dark:text-[#DCC3A3]/60'
                      }`}
                    >
                      <Star className="h-3.5 w-3.5" />
                    </button>

                    <button
                      type="button"
                      onClick={() =>
                        handleBulkPatch(
                          [letter.id],
                          {status: isUnread ? 'read' : 'unread'},
                          isUnread ? '읽음' : '안 읽음'
                        )
                      }
                      title={isUnread ? '읽음 표시' : '안 읽음 표시'}
                      className="rounded-xs border border-[#DCC3A3] p-1.5 text-[#302019]/75 hover:border-[#713D16] dark:border-[#4A3226] dark:text-[#DCC3A3]"
                    >
                      <Check className="h-3.5 w-3.5" />
                    </button>

                    <button
                      type="button"
                      onClick={() =>
                        handleBulkPatch(
                          [letter.id],
                          {status: letter.status === 'archived' ? 'read' : 'archived'},
                          letter.status === 'archived' ? '복원' : '보관'
                        )
                      }
                      title="보관"
                      className="rounded-xs border border-[#DCC3A3] p-1.5 text-[#302019]/75 hover:border-[#713D16] dark:border-[#4A3226] dark:text-[#DCC3A3]"
                    >
                      <Archive className="h-3.5 w-3.5" />
                    </button>

                    {letter.status !== 'trash' ? (
                      <button
                        type="button"
                        onClick={() =>
                          handleBulkPatch([letter.id], {status: 'trash'}, '휴지통 이동')
                        }
                        title="휴지통"
                        className="rounded-xs border border-[#DCC3A3] p-1.5 text-[#8C2B22] hover:border-[#8C2B22] dark:border-[#4A3226] dark:text-[#F4ACA4]"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => handlePermanentDelete([letter.id])}
                        className="rounded-xs bg-[#8C2B22] px-2 py-1 text-[11px] font-semibold text-[#F8EEDD]"
                      >
                        영구삭제
                      </button>
                    )}
                  </div>
                </div>
              </article>
            );
          })
        )}

        {hasMore && (
          <div className="pt-2 text-center">
            <button
              type="button"
              disabled={loading}
              onClick={() => loadFolder(folder, true, cursorDoc)}
              className="rounded-sm border border-[#713D16] px-4 py-2 text-xs font-semibold text-[#713D16] hover:bg-[#F3E6D0] dark:border-[#AC7D55] dark:text-[#F8EEDD]"
            >
              {loading ? '불러오는 중...' : '이전 쪽지 더 불러오기'}
            </button>
          </div>
        )}
      </div>

      {/* Private Fanart Lightbox Modal */}
      {lightbox && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="팬아트 이미지 확대 보기"
          className="fixed inset-0 z-[100] flex items-center justify-center bg-black/80 p-4"
          onClick={() => setLightbox(null)}
        >
          <div
            className="flex max-h-[92vh] w-full max-w-4xl flex-col overflow-hidden rounded-sm border-2 border-[#AC7D55] bg-[#1B110C] text-[#F8EEDD] shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#4A3226] px-4 py-2.5 text-xs">
              <div className="min-w-0">
                <p className="truncate font-bold">{lightbox.attachment.name}</p>
                <p className="font-mono-tabular text-[11px] text-[#DCC3A3]/75">
                  {lightbox.attachment.mimeType} · {formatStorageBytes(lightbox.attachment.size)}
                </p>
              </div>
              <div className="flex shrink-0 items-center gap-1.5">
                {onImportFanartToScrapbook && (
                  <button
                    type="button"
                    onClick={() =>
                      setScrapbookModal({
                        attachment: lightbox.attachment,
                        consentChecked: false,
                        setAsThumbnail: true,
                        copying: false,
                      })
                    }
                    className="inline-flex items-center gap-1 rounded-xs border border-[#566B50] bg-[#566B50] px-2.5 py-1.5 font-semibold text-[#F8EEDD] hover:bg-[#465940]"
                  >
                    <BookOpen className="h-3.5 w-3.5" />
                    <span>SCRAPBOOK으로</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => void handleDownloadAttachment(lightbox.attachment)}
                  className="inline-flex items-center gap-1 rounded-xs border border-[#AC7D55] bg-[#241711] px-2.5 py-1.5 font-semibold text-[#F5DFA4] hover:bg-[#713D16]"
                >
                  <Download className="h-3.5 w-3.5" />
                  <span>원본 다운로드</span>
                </button>
                <button
                  type="button"
                  onClick={() =>
                    handleDeleteSingleAttachment(lightbox.letterId, lightbox.attachment)
                  }
                  className="inline-flex items-center gap-1 rounded-xs bg-[#8C2B22] px-2.5 py-1.5 font-semibold text-[#F8EEDD] hover:bg-[#721F18]"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  <span>삭제</span>
                </button>
                <button
                  type="button"
                  onClick={() => setLightbox(null)}
                  aria-label="닫기"
                  className="rounded-xs border border-[#4A3226] p-1.5 text-[#DCC3A3] hover:text-[#F8EEDD]"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>
            <div className="flex min-h-0 flex-1 items-center justify-center overflow-auto bg-[#120B08] p-3">
              <img
                src={lightbox.objectUrl}
                alt={lightbox.attachment.name}
                className="max-h-[78vh] w-auto max-w-full object-contain"
              />
            </div>
          </div>
        </div>
      )}

      {/* SCRAPBOOK Public Copy & Consent Confirmation Modal */}
      {scrapbookModal && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="SCRAPBOOK 팬아트 가져오기 확인"
          className="fixed inset-0 z-[110] flex items-center justify-center bg-[#1A100C]/80 p-4"
          onClick={() => !scrapbookModal.copying && setScrapbookModal(null)}
        >
          <div
            className="w-full max-w-md rounded-sm border-2 border-[#713D16] bg-[#FBF5EA] p-5 text-[#302019] shadow-2xl dark:border-[#AC7D55] dark:bg-[#241711] dark:text-[#F8EEDD]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-2 border-b border-[#DCC3A3] pb-3 dark:border-[#4A3226]">
              <div>
                <p className="font-pixel text-[11px] font-bold text-[#713D16] dark:text-[#AC7D55]">
                  SCRAPBOOK IMPORT
                </p>
                <h3 className="text-base font-bold">팬아트 이미지 가져오기</h3>
              </div>
              <button
                type="button"
                disabled={scrapbookModal.copying}
                onClick={() => setScrapbookModal(null)}
                className="rounded-xs p-1 opacity-70 hover:opacity-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="mt-4 space-y-3 text-xs leading-relaxed">
              <p className="rounded-xs border border-[#DCC3A3] bg-[#F3E6D0] px-3 py-2 font-medium dark:border-[#4A3226] dark:bg-[#1B110C]">
                선택 파일: <strong>{scrapbookModal.attachment.name}</strong> (
                {formatStorageBytes(scrapbookModal.attachment.size)})
              </p>
              <ul className="list-disc space-y-1 pl-4 text-[#302019]/85 dark:text-[#DCC3A3]">
                <li>익명 쪽지 원문, 닉네임, 주제 및 수신 정보는 복사되지 않습니다.</li>
                <li>비공개 <code>unmind-fanart</code> 버킷 접근 설정은 변경되지 않습니다.</li>
                <li>이 이미지만 공개 저장소(<code>unmind-uploads</code>)로 별도 복사되며, 원본 쪽지를 삭제해도 게시글 이미지는 유지됩니다.</li>
                <li>임시저장 상태로 열리므로 제목·본문·작가명을 직접 작성한 뒤 공개할 수 있습니다.</li>
              </ul>

              <label className="flex cursor-pointer items-center gap-2 pt-1 font-semibold">
                <input
                  type="checkbox"
                  checked={scrapbookModal.setAsThumbnail}
                  onChange={(e) =>
                    setScrapbookModal((prev) =>
                      prev ? {...prev, setAsThumbnail: e.target.checked} : prev
                    )
                  }
                  className="h-4 w-4 accent-[#713D16]"
                />
                <span>대표 썸네일로도 함께 설정</span>
              </label>

              <label className="flex cursor-pointer items-start gap-2 rounded-xs border border-[#566B50]/60 bg-[#566B50]/10 p-2.5 font-bold text-[#2F3F2B] dark:text-[#DCEBD7]">
                <input
                  type="checkbox"
                  checked={scrapbookModal.consentChecked}
                  onChange={(e) =>
                    setScrapbookModal((prev) =>
                      prev ? {...prev, consentChecked: e.target.checked} : prev
                    )
                  }
                  className="mt-0.5 h-4 w-4 shrink-0 accent-[#566B50]"
                />
                <span>[필수] 제작자로부터 공개 게시 동의를 받은 팬아트임을 확인했습니다.</span>
              </label>
            </div>

            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                disabled={scrapbookModal.copying}
                onClick={() => setScrapbookModal(null)}
                className="rounded-sm border border-[#DCC3A3] px-4 py-2 text-xs font-semibold dark:border-[#4A3226]"
              >
                취소
              </button>
              <button
                type="button"
                disabled={!scrapbookModal.consentChecked || scrapbookModal.copying}
                onClick={async () => {
                  const target = scrapbookModal;
                  setScrapbookModal((prev) => (prev ? {...prev, copying: true} : prev));
                  try {
                    const copied = await copyFanartToPublicStorage(
                      target.attachment.key,
                      true,
                      target.attachment.name
                    );
                    setScrapbookModal(null);
                    setLightbox(null);
                    onToast('success', '팬아트 이미지를 공개 저장소로 안전하게 복사했습니다.');
                    onImportFanartToScrapbook?.({
                      imageUrl: copied.url,
                      imageAlt: copied.originalName || target.attachment.name,
                      setAsThumbnail: target.setAsThumbnail,
                      token: Date.now(),
                    });
                  } catch (err) {
                    setScrapbookModal((prev) => (prev ? {...prev, copying: false} : prev));
                    onToast(
                      'error',
                      formatSafeErrorMessage(err, '공개 저장소로 복사하지 못했습니다.')
                    );
                  }
                }}
                className="inline-flex items-center gap-1.5 rounded-sm bg-[#566B50] px-4 py-2 text-xs font-bold text-[#F8EEDD] hover:bg-[#465940] disabled:opacity-45"
              >
                {scrapbookModal.copying && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                <span>{scrapbookModal.copying ? '복사 중...' : '복사 후 글 작성하기'}</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Publish to Guestbook & Barista Public Reply Modal */}
      {guestbookModal && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="방문자 방명록 공개 및 답변 작성"
          className="fixed inset-0 z-[110] flex items-center justify-center bg-[#1A100C]/80 p-4"
          onClick={() => !guestbookModal.saving && setGuestbookModal(null)}
        >
          <div
            className="flex max-h-[92vh] w-full max-w-xl flex-col overflow-hidden rounded-sm border-2 border-[#713D16] bg-[#FBF5EA] text-[#302019] shadow-2xl dark:border-[#AC7D55] dark:bg-[#241711] dark:text-[#F8EEDD]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-2 border-b border-[#DCC3A3] px-5 py-4 dark:border-[#4A3226]">
              <div>
                <p className="font-pixel text-[11px] font-bold text-[#566B50] dark:text-[#96B78B]">
                  GUESTBOOK PUBLISH · PUBLIC REPLY
                </p>
                <h3 className="text-base font-bold">방문자 방명록 공개 및 답변</h3>
              </div>
              <button
                type="button"
                disabled={guestbookModal.saving}
                onClick={() => setGuestbookModal(null)}
                aria-label="닫기"
                className="rounded-xs p-1 opacity-70 hover:opacity-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form
              className="flex-1 space-y-3 overflow-y-auto px-5 py-4 text-xs"
              onSubmit={async (e) => {
                e.preventDefault();
                if (!guestbookModal.consentChecked || guestbookModal.saving) return;
                const trimmedTitle = guestbookModal.title.trim();
                const trimmedContent = guestbookModal.content.trim();
                if (!trimmedTitle || !trimmedContent) {
                  onToast('error', '제목과 공개할 본문 내용을 입력해 주세요.');
                  return;
                }
                setGuestbookModal((prev) => (prev ? {...prev, saving: true} : prev));
                try {
                  const trimmedReply = guestbookModal.adminReply.trim();
                  const dateText =
                    guestbookModal.publishedAt.trim() ||
                    new Date().toISOString().slice(0, 10).replace(/-/g, '.');
                  const nextNum = guestbookCount + 1;
                  await firestoreService.saveNotice(
                    {
                      id: makeSafeDocId('guestbook'),
                      pinCode: `GB-${String(nextNum).padStart(2, '0')}`,
                      category: '방문자 방명록',
                      title: trimmedTitle.slice(0, 180),
                      publishedAt: dateText.slice(0, 32),
                      isPinned: false,
                      isPublic: guestbookModal.isPublic,
                      sortOrder: 0,
                      content: trimmedContent.slice(0, 4000),
                      authorName: (guestbookModal.authorName.trim() || '익명의 단골 손님').slice(0, 64),
                      isVisitorPost: true,
                      adminReply: trimmedReply.slice(0, 2000),
                      adminRepliedAt: trimmedReply ? dateText.slice(0, 32) : '',
                    },
                    true
                  );
                  if (guestbookModal.wasUnread) {
                    await firestoreService.updateLettersBulk([guestbookModal.letterId], {
                      status: 'read',
                    });
                    setItems((prev) =>
                      prev.map((it) =>
                        it.id === guestbookModal.letterId ? {...it, status: 'read'} : it
                      )
                    );
                  }
                  const wasPublic = guestbookModal.isPublic;
                  setGuestbookModal(null);
                  if (onNoticePublished) {
                    await onNoticePublished();
                  } else {
                    await onRefreshDashboardCounts();
                  }
                  onToast(
                    'success',
                    wasPublic
                      ? '방문자 방명록에 공개 게시되었습니다. (공지사항 및 게시판 관리에서 수정·숨김 가능)'
                      : '방문자 방명록 비공개 초안으로 저장되었습니다.'
                  );
                } catch (err) {
                  setGuestbookModal((prev) => (prev ? {...prev, saving: false} : prev));
                  onToast('error', `방명록 게시 실패: ${formatSafeErrorMessage(err)}`);
                }
              }}
            >
              <p className="rounded-xs border border-[#AC7D55]/60 bg-[#F3E6D0] p-2.5 leading-relaxed text-[#302019]/90 dark:border-[#6A4835] dark:bg-[#1B110C] dark:text-[#DCC3A3]">
                개인정보나 민감한 내용이 있으면 아래 본문에서 수정·삭제한 뒤 게시하세요. 비공개 첨부파일(팬아트)과 보낸 사람 식별 정보는 복사되지 않습니다.
              </p>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <div className="sm:col-span-2">
                  <label className="block font-semibold">방명록 제목 *</label>
                  <input
                    type="text"
                    required
                    maxLength={180}
                    value={guestbookModal.title}
                    onChange={(e) =>
                      setGuestbookModal((prev) =>
                        prev ? {...prev, title: e.target.value} : prev
                      )
                    }
                    className="mt-1 w-full rounded-sm border border-[#DCC3A3] bg-[#F8EEDD] px-3 py-2 text-xs dark:border-[#4A3226] dark:bg-[#1B110C]"
                  />
                </div>
                <div>
                  <label className="block font-semibold">게시 날짜</label>
                  <input
                    type="text"
                    maxLength={32}
                    value={guestbookModal.publishedAt}
                    onChange={(e) =>
                      setGuestbookModal((prev) =>
                        prev ? {...prev, publishedAt: e.target.value} : prev
                      )
                    }
                    className="mt-1 w-full rounded-sm border border-[#DCC3A3] bg-[#F8EEDD] px-3 py-2 font-mono-tabular text-xs dark:border-[#4A3226] dark:bg-[#1B110C]"
                  />
                </div>
              </div>

              <div>
                <label className="block font-semibold">표시 별칭 (최대 64자)</label>
                <input
                  type="text"
                  maxLength={64}
                  value={guestbookModal.authorName}
                  onChange={(e) =>
                    setGuestbookModal((prev) =>
                      prev ? {...prev, authorName: e.target.value} : prev
                    )
                  }
                  placeholder="익명의 단골 손님"
                  className="mt-1 w-full rounded-sm border border-[#DCC3A3] bg-[#F8EEDD] px-3 py-2 text-xs dark:border-[#4A3226] dark:bg-[#1B110C]"
                />
              </div>

              <div>
                <label className="block font-semibold">공개할 쪽지 본문 * (편집 가능)</label>
                <textarea
                  required
                  rows={5}
                  maxLength={4000}
                  value={guestbookModal.content}
                  onChange={(e) =>
                    setGuestbookModal((prev) =>
                      prev ? {...prev, content: e.target.value} : prev
                    )
                  }
                  className="mt-1 w-full rounded-sm border border-[#DCC3A3] bg-[#F8EEDD] px-3 py-2 text-xs leading-relaxed dark:border-[#4A3226] dark:bg-[#1B110C]"
                />
              </div>

              <div>
                <label className="block font-semibold text-[#566B50] dark:text-[#96B78B]">
                  바리스타 공개 답변 (선택, 최대 2,000자)
                </label>
                <textarea
                  rows={4}
                  maxLength={2000}
                  value={guestbookModal.adminReply}
                  onChange={(e) =>
                    setGuestbookModal((prev) =>
                      prev ? {...prev, adminReply: e.target.value} : prev
                    )
                  }
                  placeholder="방명록 아래에 함께 보여줄 바리스타의 답변을 남겨보세요."
                  className="mt-1 w-full rounded-sm border border-[#566B50]/60 bg-[#F8EEDD] px-3 py-2 text-xs leading-relaxed focus:border-[#566B50] focus:outline-none dark:border-[#96B78B]/50 dark:bg-[#1B110C]"
                />
              </div>

              <label className="flex cursor-pointer items-center gap-2 font-semibold">
                <input
                  type="checkbox"
                  checked={guestbookModal.isPublic}
                  onChange={(e) =>
                    setGuestbookModal((prev) =>
                      prev ? {...prev, isPublic: e.target.checked} : prev
                    )
                  }
                  className="h-4 w-4 accent-[#713D16]"
                />
                <span>방문자 방명록에 바로 공개 (해제 시 비공개 초안으로 저장)</span>
              </label>

              <label className="flex cursor-pointer items-start gap-2 rounded-xs border border-[#566B50]/60 bg-[#566B50]/10 p-2.5 font-bold text-[#2F3F2B] dark:text-[#DCEBD7]">
                <input
                  type="checkbox"
                  checked={guestbookModal.consentChecked}
                  onChange={(e) =>
                    setGuestbookModal((prev) =>
                      prev ? {...prev, consentChecked: e.target.checked} : prev
                    )
                  }
                  className="mt-0.5 h-4 w-4 shrink-0 accent-[#566B50]"
                />
                <span>[필수] 공개해도 괜찮은 내용이며 개인정보·비방이 포함되지 않음을 확인했습니다.</span>
              </label>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  disabled={guestbookModal.saving}
                  onClick={() => setGuestbookModal(null)}
                  className="rounded-sm border border-[#DCC3A3] px-4 py-2 text-xs font-semibold dark:border-[#4A3226]"
                >
                  취소
                </button>
                <button
                  type="submit"
                  disabled={!guestbookModal.consentChecked || guestbookModal.saving}
                  className="inline-flex items-center gap-1.5 rounded-sm bg-[#566B50] px-4 py-2 text-xs font-bold text-[#F8EEDD] hover:bg-[#465940] disabled:opacity-45"
                >
                  {guestbookModal.saving && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                  <span>
                    {guestbookModal.saving
                      ? '저장 중...'
                      : guestbookModal.isPublic
                        ? '방명록에 공개 게시하기'
                        : '비공개 초안 저장하기'}
                  </span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
