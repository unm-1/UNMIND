import React, {useCallback, useEffect, useMemo, useState} from 'react';
import {
  Archive,
  Check,
  CheckSquare,
  Inbox,
  MailOpen,
  RefreshCw,
  Search,
  Shield,
  Square,
  Star,
  Trash2,
} from 'lucide-react';
import type {DocumentData, QueryDocumentSnapshot} from 'firebase/firestore';
import {firestoreService} from '../../services/firestoreService';
import type {AdminLetterItem, LetterPolicyConfig, LetterStatus} from '../../types/cafe';
import {formatKoreanDateTime, type ConfirmDialogState, type ToastKind} from './AdminHelpers';

type InboxFolder = 'all' | 'unread' | 'starred' | 'archived' | 'trash';

interface AdminInboxSectionProps {
  letterPolicy: LetterPolicyConfig;
  lettersEnabled: boolean;
  onSaveLetterPolicy: (nextPolicy: LetterPolicyConfig, lettersEnabled: boolean) => Promise<void>;
  onRefreshDashboardCounts: () => Promise<void>;
  onToast: (kind: ToastKind, text: string) => void;
  onRequestConfirm: (dialog: ConfirmDialogState) => void;
  onDirtyChange: (dirty: boolean) => void;
}

const FOLDER_TABS: Array<{id: InboxFolder; label: string; icon: React.ReactNode}> = [
  {id: 'all', label: '전체 수신함', icon: <Inbox className="h-3.5 w-3.5" />},
  {id: 'unread', label: '안 읽음', icon: <MailOpen className="h-3.5 w-3.5" />},
  {id: 'starred', label: '즐겨찾기', icon: <Star className="h-3.5 w-3.5" />},
  {id: 'archived', label: '보관함', icon: <Archive className="h-3.5 w-3.5" />},
  {id: 'trash', label: '휴지통', icon: <Trash2 className="h-3.5 w-3.5" />},
];

export const AdminInboxSection: React.FC<AdminInboxSectionProps> = ({
  letterPolicy,
  lettersEnabled,
  onSaveLetterPolicy,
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

  const [policyDraft, setPolicyDraft] = useState<LetterPolicyConfig>(letterPolicy);
  const [lettersEnabledDraft, setLettersEnabledDraft] = useState<boolean>(lettersEnabled);
  const [savingPolicy, setSavingPolicy] = useState(false);
  const [purgingLogs, setPurgingLogs] = useState(false);
  const [apiStatus, setApiStatus] = useState<{
    checked: boolean;
    configured: boolean;
    acceptingLetters: boolean;
  }>({checked: false, configured: false, acceptingLetters: false});

  const refreshApiStatus = useCallback(async () => {
    try {
      const res = await fetch('/api/letters', {method: 'GET', headers: {Accept: 'application/json'}});
      if (!res.ok) {
        setApiStatus({checked: true, configured: false, acceptingLetters: false});
        return;
      }
      const data = (await res.json()) as {configured?: boolean; acceptingLetters?: boolean};
      setApiStatus({
        checked: true,
        configured: Boolean(data.configured),
        acceptingLetters: Boolean(data.acceptingLetters),
      });
    } catch {
      setApiStatus({checked: true, configured: false, acceptingLetters: false});
    }
  }, []);

  useEffect(() => {
    void refreshApiStatus();
  }, [refreshApiStatus]);

  useEffect(() => {
    setPolicyDraft(letterPolicy);
  }, [letterPolicy]);

  useEffect(() => {
    setLettersEnabledDraft(lettersEnabled);
  }, [lettersEnabled]);

  const loadFolder = useCallback(
    async (targetFolder: InboxFolder, append: boolean, cursor?: QueryDocumentSnapshot<DocumentData> | null) => {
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
        onToast('error', `쪽지 목록을 불러오지 못했습니다: ${err instanceof Error ? err.message : ''}`);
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
            item.message.toLowerCase().includes(q)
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
      onToast('error', `변경 실패: ${err instanceof Error ? err.message : '오류'}`);
    }
  };

  const handlePermanentDelete = (ids: string[]) => {
    if (ids.length === 0) return;
    onRequestConfirm({
      title: '익명 쪽지 영구 삭제',
      description: `선택한 ${ids.length}건의 쪽지를 영구 삭제하시겠습니까? 삭제 후 복구할 수 없습니다.`,
      confirmLabel: '영구 삭제',
      danger: true,
      onConfirm: async () => {
        try {
          await firestoreService.deleteLettersPermanently(ids);
          onToast('success', `${ids.length}건의 쪽지를 영구 삭제했습니다.`);
          setSelectedIds([]);
          await Promise.all([loadFolder(folder, false), onRefreshDashboardCounts()]);
        } catch (err) {
          onToast('error', `영구 삭제 실패: ${err instanceof Error ? err.message : '오류'}`);
        }
      },
    });
  };

  const handleSavePolicySubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingPolicy(true);
    try {
      await onSaveLetterPolicy(policyDraft, lettersEnabledDraft);
      await refreshApiStatus();
      onDirtyChange(false);
      onToast('success', '익명 쪽지 수신 및 스팸 방지 설정이 저장되었습니다.');
    } catch (err) {
      onToast('error', `설정 저장 실패: ${err instanceof Error ? err.message : '오류'}`);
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
      onToast('error', `로그 정리 실패: ${err instanceof Error ? err.message : '오류'}`);
    } finally {
      setPurgingLogs(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#DCC3A3] pb-4 dark:border-[#4A3226]">
        <div>
          <p className="font-pixel text-xs font-semibold text-[#713D16] dark:text-[#AC7D55]">
            ANONYMOUS INBOX · LETTER BOX
          </p>
          <h2 className="mt-1 text-xl font-bold text-[#302019] dark:text-[#F8EEDD]">
            익명 쪽지 수신함 및 스팸 정책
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
            <span>수신 ON/OFF · 스팸 제한 설정</span>
          </button>

          <button
            type="button"
            onClick={() => loadFolder(folder, false)}
            className="inline-flex items-center gap-1.5 rounded-sm border border-[#DCC3A3] bg-[#F8EEDD] px-3 py-2 text-xs font-medium text-[#302019] hover:border-[#713D16] dark:border-[#4A3226] dark:bg-[#1B110C] dark:text-[#DCC3A3]"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>새로고침</span>
          </button>
        </div>
      </div>

      <div className="rounded-sm border border-[#AC7D55] bg-[#F3E6D0] px-4 py-3 text-xs text-[#302019] dark:border-[#6A4835] dark:bg-[#1B110C] dark:text-[#DCC3A3]">
        {!apiStatus.checked
          ? 'Cloudflare Pages 서버 API(/api/letters) 연결 상태를 확인하는 중입니다...'
          : !apiStatus.configured
            ? 'Cloudflare Pages Secrets(FIREBASE_SERVICE_ACCOUNT_JSON, RATE_LIMIT_PEPPER) 및 서비스 계정 IAM 설정이 완료되기 전까지 방문자 공개 전송은 안전하게 비활성화됩니다.'
            : apiStatus.acceptingLetters && lettersEnabled && letterPolicy.acceptingLetters
              ? 'Cloudflare Pages 서버 API(/api/letters) 및 Turnstile 검증이 정상 연결되어 익명 쪽지를 공개 수신 중입니다.'
              : 'Cloudflare Pages 서버 API(/api/letters) 보안 키 연결 확인됨 · 현재 공개 수신은 비활성화(OFF) 상태입니다. 보안 검증 확인 후 아래 설정에서 공개 수신을 켤 수 있습니다.'}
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
                익명 쪽지 수신 및 자동 스팸 방어 정책
              </h3>
              <p className="mt-0.5 text-xs text-[#302019]/75 dark:text-[#DCC3A3]/75">
                Cloudflare Pages 서버 API(/api/letters)가 아래 수신 여부·한도·금지 안내 문구 정책을 트랜잭션으로 실시간 적용합니다.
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
              {savingPolicy ? '저장 중...' : '스팸 정책 저장'}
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
              placeholder="별칭·내용 검색"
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
            현재 폴더에 표시할 익명 쪽지가 없습니다.
          </div>
        ) : (
          filteredItems.map((letter) => {
            const isSelected = selectedIds.includes(letter.id);
            const isUnread = letter.status === 'unread';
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
                  <div className="flex items-start gap-2.5">
                    <button
                      type="button"
                      onClick={() => toggleSelectOne(letter.id)}
                      aria-label="선택"
                      className="mt-0.5 text-[#713D16] dark:text-[#AC7D55]"
                    >
                      {isSelected ? (
                        <CheckSquare className="h-4 w-4" />
                      ) : (
                        <Square className="h-4 w-4" />
                      )}
                    </button>
                    <div>
                      <div className="flex flex-wrap items-center gap-2 text-xs">
                        {isUnread && (
                          <span className="rounded-xs bg-[#713D16] px-1.5 py-0.5 font-pixel text-[10px] font-bold text-[#F8EEDD] dark:bg-[#AC7D55] dark:text-[#1A100C]">
                            NEW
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
                      <p className="mt-2 whitespace-pre-wrap text-sm leading-relaxed text-[#302019] dark:text-[#F8EEDD]">
                        {letter.message}
                      </p>
                    </div>
                  </div>

                  {/* Single-Item Actions */}
                  <div className="flex shrink-0 items-center gap-1">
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
    </div>
  );
};
