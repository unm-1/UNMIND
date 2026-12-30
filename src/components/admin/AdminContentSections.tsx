import React, {useMemo, useState} from 'react';
import {
  ArrowDown,
  ArrowUp,
  Eye,
  EyeOff,
  MessageSquareReply,
  Pin,
  Plus,
  Trash2,
} from 'lucide-react';
import {firestoreService, makeSafeDocId} from '../../services/firestoreService';
import {getViewCount} from '../../services/viewCountService';
import type {
  NoticeItem,
  SiteSettingsConfig,
} from '../../types/cafe';
import {
  formatSafeErrorMessage,
  type ConfirmDialogState,
  type ToastKind,
} from './AdminHelpers';
import {MarkdownEditorField} from './MarkdownEditorField';
export {AdminWorksSection} from './AdminWorksSection';

interface AdminNoticesSectionProps {
  notices: NoticeItem[];
  siteSettings: SiteSettingsConfig;
  postViews?: Record<string, number>;
  onSaveSiteSettings: (next: SiteSettingsConfig) => Promise<void>;
  onReload: () => Promise<void>;
  onToast: (kind: ToastKind, text: string) => void;
  onRequestConfirm: (dialog: ConfirmDialogState) => void;
  onDirtyChange: (dirty: boolean) => void;
}

export const AdminNoticesSection: React.FC<AdminNoticesSectionProps> = ({
  notices,
  siteSettings,
  postViews,
  onSaveSiteSettings,
  onReload,
  onToast,
  onRequestConfirm,
  onDirtyChange,
}) => {
  const [editing, setEditing] = useState<NoticeItem | null>(null);
  const [isNew, setIsNew] = useState(false);
  const [saving, setSaving] = useState(false);

  const sortedNotices = useMemo(() => {
    return [...notices].sort((a, b) => {
      if (Boolean(a.isPinned) !== Boolean(b.isPinned)) return a.isPinned ? -1 : 1;
      return (a.sortOrder ?? 0) - (b.sortOrder ?? 0);
    });
  }, [notices]);

  const startNewNotice = () => {
    setIsNew(true);
    setEditing({
      id: makeSafeDocId('notice'),
      pinCode: `PIN-${String(notices.length + 1).padStart(2, '0')}`,
      category: '운영 안내',
      title: '',
      publishedAt: new Date().toISOString().slice(0, 10).replace(/-/g, '.'),
      isPinned: false,
      isPublic: true,
      sortOrder: notices.length + 1,
      content: '',
      authorName: 'UNMIND BARISTA',
      isVisitorPost: false,
    });
    onDirtyChange(true);
  };

  const handleSaveNotice = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editing || !editing.title.trim()) {
      onToast('error', '게시글 제목을 입력해 주세요.');
      return;
    }
    setSaving(true);
    try {
      const today = new Date().toISOString().slice(0, 10).replace(/-/g, '.');
      const hasReply = Boolean(editing.adminReply?.trim());
      const toSave: NoticeItem = {
        ...editing,
        adminReply: hasReply ? editing.adminReply : '',
        adminRepliedAt: hasReply ? editing.adminRepliedAt?.trim() || today : '',
      };
      await firestoreService.saveNotice(toSave, isNew);
      onDirtyChange(false);
      setEditing(null);
      await onReload();
      onToast('success', '공지/게시글이 저장되었습니다.');
    } catch (err) {
      onToast('error', `저장 실패: ${formatSafeErrorMessage(err)}`);
    } finally {
      setSaving(false);
    }
  };

  const handleToggleBoardSwitch = async (field: 'boardEnabled' | 'visitorPostingEnabled') => {
    try {
      const next = {...siteSettings, [field]: !siteSettings[field]};
      await onSaveSiteSettings(next);
      onToast('success', '게시판 운영 설정이 변경되었습니다.');
    } catch (err) {
      onToast('error', `변경 실패: ${formatSafeErrorMessage(err)}`);
    }
  };

  const handleMoveOrder = async (index: number, delta: -1 | 1) => {
    const targetIdx = index + delta;
    if (targetIdx < 0 || targetIdx >= sortedNotices.length) return;
    const curr = sortedNotices[index];
    const other = sortedNotices[targetIdx];
    const aOrder = curr.sortOrder ?? index + 1;
    const bOrder = other.sortOrder ?? targetIdx + 1;
    try {
      await firestoreService.saveNotice({...curr, sortOrder: bOrder}, false);
      await firestoreService.saveNotice({...other, sortOrder: aOrder}, false);
      await onReload();
      onToast('info', '게시글 정렬 순서를 변경했습니다.');
    } catch (err) {
      onToast('error', `순서 변경 실패: ${formatSafeErrorMessage(err)}`);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#DCC3A3] pb-4 dark:border-[#4A3226]">
        <div>
          <p className="font-pixel text-xs font-semibold text-[#713D16] dark:text-[#AC7D55]">
            NOTICE &amp; BOARD MANAGER
          </p>
          <h2 className="mt-1 text-xl font-bold text-[#302019] dark:text-[#F8EEDD]">
            공지사항 및 게시판 관리
          </h2>
        </div>

        <button
          type="button"
          onClick={startNewNotice}
          className="inline-flex items-center gap-1.5 rounded-sm bg-[#713D16] px-4 py-2 text-xs font-semibold text-[#F8EEDD] hover:bg-[#5B3010] dark:bg-[#AC7D55] dark:text-[#1A100C]"
        >
          <Plus className="h-3.5 w-3.5" />
          <span>새 공지·게시글 작성</span>
        </button>
      </div>

      {/* Board Feature Toggles */}
      <div className="flex flex-wrap items-center gap-4 rounded-sm border border-[#DCC3A3] bg-[#F3E6D0] p-4 text-xs dark:border-[#4A3226] dark:bg-[#1B110C]">
        <label className="flex items-center gap-2 font-semibold">
          <input
            type="checkbox"
            checked={siteSettings.boardEnabled}
            onChange={() => handleToggleBoardSwitch('boardEnabled')}
            className="accent-[#713D16]"
          />
          <span>공지사항 게시판 공개 (ON/OFF)</span>
        </label>
        <label className="flex items-center gap-2 font-semibold">
          <input
            type="checkbox"
            checked={siteSettings.visitorPostingEnabled}
            onChange={() => handleToggleBoardSwitch('visitorPostingEnabled')}
            className="accent-[#713D16]"
          />
          <span>방문자 방명록 안내 표시 (Turnstile 승인 연동)</span>
        </label>
      </div>

      {editing && (
        <form
          onSubmit={handleSaveNotice}
          className="space-y-3 rounded-sm border-2 border-[#713D16] bg-[#F3E6D0] p-5 dark:border-[#AC7D55] dark:bg-[#1B110C]"
        >
          <h3 className="text-sm font-bold">
            {isNew ? '새 공지사항 작성' : `공지 수정: ${editing.title}`}
          </h3>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-4">
            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold">제목 *</label>
              <input
                type="text"
                required
                value={editing.title}
                onChange={(e) => {
                  setEditing({...editing, title: e.target.value});
                  onDirtyChange(true);
                }}
                className="mt-1 w-full rounded-sm border border-[#DCC3A3] bg-[#F8EEDD] px-3 py-2 text-xs dark:border-[#4A3226] dark:bg-[#241711]"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold">카테고리</label>
              <select
                value={editing.category}
                onChange={(e) => {
                  setEditing({
                    ...editing,
                    category: e.target.value as NoticeItem['category'],
                  });
                  onDirtyChange(true);
                }}
                className="mt-1 w-full rounded-sm border border-[#DCC3A3] bg-[#F8EEDD] px-3 py-2 text-xs dark:border-[#4A3226] dark:bg-[#241711]"
              >
                <option value="운영 안내">운영 안내</option>
                <option value="출시 공지">출시 공지</option>
                <option value="이벤트">이벤트</option>
                <option value="방문자 방명록">방문자 방명록</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold">핀 코드 / 날짜</label>
              <input
                type="text"
                value={editing.publishedAt}
                onChange={(e) => {
                  setEditing({...editing, publishedAt: e.target.value});
                  onDirtyChange(true);
                }}
                className="mt-1 w-full rounded-sm border border-[#DCC3A3] bg-[#F8EEDD] px-3 py-2 font-mono-tabular text-xs dark:border-[#4A3226] dark:bg-[#241711]"
              />
            </div>
          </div>

          {(editing.category === '방문자 방명록' || editing.isVisitorPost) && (
            <div>
              <label className="block text-xs font-semibold">작성자 별칭 (최대 64자)</label>
              <input
                type="text"
                maxLength={64}
                value={editing.authorName ?? ''}
                onChange={(e) => {
                  setEditing({...editing, authorName: e.target.value});
                  onDirtyChange(true);
                }}
                placeholder="익명의 단골 손님"
                className="mt-1 w-full rounded-sm border border-[#DCC3A3] bg-[#F8EEDD] px-3 py-2 text-xs sm:max-w-xs dark:border-[#4A3226] dark:bg-[#241711]"
              />
            </div>
          )}

          <MarkdownEditorField
            label="공지사항 내용 (마크다운 지원)"
            required
            rows={6}
            placeholder="공지사항 내용을 입력하세요. # 제목, **굵게**, *기울기*, ![](이미지주소), ```블록코드``` 사용 가능"
            value={editing.content}
            onChange={(nextVal) => {
              setEditing({...editing, content: nextVal});
              onDirtyChange(true);
            }}
            helperText="지원: # 제목, **굵게**, *기울기*, ~~취소선~~, `코드`, ```블록코드```, - 목록, [링크](주소), ![](이미지주소)"
          />

          <div className="space-y-2 rounded-sm border border-[#566B50]/50 bg-[#566B50]/5 p-3.5 dark:border-[#96B78B]/40 dark:bg-[#241711]">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <div className="sm:col-span-2">
                <label className="flex items-center gap-1.5 text-xs font-semibold text-[#3F5739] dark:text-[#96B78B]">
                  <MessageSquareReply className="h-3.5 w-3.5" />
                  <span>바리스타 공개 답변 / 댓글 (선택, 최대 2,000자)</span>
                </label>
              </div>
              <div>
                <input
                  type="text"
                  maxLength={32}
                  value={editing.adminRepliedAt ?? ''}
                  onChange={(e) => {
                    setEditing({...editing, adminRepliedAt: e.target.value});
                    onDirtyChange(true);
                  }}
                  placeholder="답변 날짜 (예: 2026.12.29)"
                  className="w-full rounded-sm border border-[#DCC3A3] bg-[#F8EEDD] px-2.5 py-1 font-mono-tabular text-[11px] dark:border-[#4A3226] dark:bg-[#1B110C]"
                />
              </div>
            </div>
            <textarea
              rows={3}
              maxLength={2000}
              value={editing.adminReply ?? ''}
              onChange={(e) => {
                const nextReply = e.target.value;
                const today = new Date().toISOString().slice(0, 10).replace(/-/g, '.');
                setEditing({
                  ...editing,
                  adminReply: nextReply,
                  adminRepliedAt: nextReply.trim()
                    ? editing.adminRepliedAt || today
                    : '',
                });
                onDirtyChange(true);
              }}
              placeholder="방문자 방명록이나 공지 아래에 공개로 표시할 답변을 작성하세요."
              className="w-full rounded-sm border border-[#DCC3A3] bg-[#F8EEDD] px-3 py-2 text-xs leading-relaxed dark:border-[#4A3226] dark:bg-[#1B110C]"
            />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-4 text-xs font-semibold">
              <label className="flex items-center gap-1.5">
                <input
                  type="checkbox"
                  checked={Boolean(editing.isPinned)}
                  onChange={(e) => {
                    setEditing({...editing, isPinned: e.target.checked});
                    onDirtyChange(true);
                  }}
                  className="accent-[#713D16]"
                />
                <span>상단 고정</span>
              </label>
              <label className="flex items-center gap-1.5">
                <input
                  type="checkbox"
                  checked={editing.isPublic !== false}
                  onChange={(e) => {
                    setEditing({...editing, isPublic: e.target.checked});
                    onDirtyChange(true);
                  }}
                  className="accent-[#713D16]"
                />
                <span>공개</span>
              </label>
            </div>

            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => {
                  setEditing(null);
                  onDirtyChange(false);
                }}
                className="rounded-xs border border-[#DCC3A3] px-3 py-1.5 text-xs"
              >
                취소
              </button>
              <button
                type="submit"
                disabled={saving}
                className="rounded-sm bg-[#713D16] px-4 py-1.5 text-xs font-semibold text-[#F8EEDD] dark:bg-[#AC7D55] dark:text-[#1A100C]"
              >
                {saving ? '저장 중...' : '저장하기'}
              </button>
            </div>
          </div>
        </form>
      )}

      <div className="space-y-2.5">
        {sortedNotices.map((not, idx) => (
          <div
            key={not.id}
            className="flex flex-wrap items-center justify-between gap-3 rounded-sm border border-[#DCC3A3] bg-[#F8EEDD] p-4 text-xs dark:border-[#4A3226] dark:bg-[#1B110C]"
          >
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2">
                {not.isPinned && (
                  <span className="rounded-xs bg-[#713D16] px-1.5 py-0.5 text-[10px] font-bold text-[#F8EEDD] dark:bg-[#AC7D55] dark:text-[#1A100C]">
                    고정
                  </span>
                )}
                {not.isPublic === false && (
                  <span className="rounded-xs bg-[#8C2B22] px-1.5 py-0.5 text-[10px] font-bold text-[#F8EEDD]">
                    비공개
                  </span>
                )}
                {not.isVisitorPost && (
                  <span className="rounded-xs border border-[#AC7D55] px-1.5 py-0.5 text-[10px] font-bold text-[#713D16] dark:text-[#F5DFA4]">
                    방문자
                  </span>
                )}
                {not.adminReply?.trim() && (
                  <span className="rounded-xs bg-[#566B50] px-1.5 py-0.5 text-[10px] font-bold text-[#F8EEDD]">
                    답변 완료
                  </span>
                )}
                <span className="text-[#713D16] dark:text-[#AC7D55]">
                  {not.category} · {not.publishedAt}
                  {not.isVisitorPost && not.authorName ? ` · ${not.authorName}` : ''}
                </span>
                <span
                  className="inline-flex items-center gap-0.5 rounded-xs border border-[#DCC3A3] bg-[#FBF5EA] px-1.5 py-0.5 font-mono-tabular text-[10px] font-semibold text-[#713D16] dark:border-[#4A3226] dark:bg-[#241711] dark:text-[#F5DFA4]"
                  title="관리자 전용 조회수"
                >
                  <Eye className="h-2.5 w-2.5" />
                  {getViewCount(postViews, 'notice', not.id).toLocaleString('ko-KR')}
                </span>
              </div>
              <p className="mt-1 truncate text-sm font-bold text-[#302019] dark:text-[#F8EEDD]">
                {not.title}
              </p>
            </div>

            <div className="flex shrink-0 items-center gap-1">
              <button
                type="button"
                onClick={() => handleMoveOrder(idx, -1)}
                className="rounded-xs border border-[#DCC3A3] p-1.5 dark:border-[#4A3226]"
                title="위로"
              >
                <ArrowUp className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={() => handleMoveOrder(idx, 1)}
                className="rounded-xs border border-[#DCC3A3] p-1.5 dark:border-[#4A3226]"
                title="아래로"
              >
                <ArrowDown className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={async () => {
                  await firestoreService.saveNotice({...not, isPinned: !not.isPinned}, false);
                  await onReload();
                  onToast('success', '고정 상태를 변경했습니다.');
                }}
                className="rounded-xs border border-[#DCC3A3] p-1.5 dark:border-[#4A3226]"
                title="상단 고정 전환"
              >
                <Pin className={`h-3.5 w-3.5 ${not.isPinned ? 'text-[#713D16] dark:text-[#AC7D55]' : 'opacity-40'}`} />
              </button>
              <button
                type="button"
                onClick={async () => {
                  await firestoreService.saveNotice({...not, isPublic: not.isPublic === false}, false);
                  await onReload();
                  onToast('success', '공개 여부를 변경했습니다.');
                }}
                className="rounded-xs border border-[#DCC3A3] p-1.5 dark:border-[#4A3226]"
                title="공개/비공개 전환"
              >
                {not.isPublic === false ? (
                  <EyeOff className="h-3.5 w-3.5 text-[#8C2B22]" />
                ) : (
                  <Eye className="h-3.5 w-3.5 text-[#566B50]" />
                )}
              </button>
              <button
                type="button"
                onClick={() => {
                  setIsNew(false);
                  setEditing({...not});
                }}
                className="rounded-xs border border-[#713D16] px-2.5 py-1 font-semibold text-[#713D16] dark:border-[#AC7D55] dark:text-[#F5DFA4]"
              >
                수정
              </button>
              <button
                type="button"
                onClick={() =>
                  onRequestConfirm({
                    title: '공지사항 삭제',
                    description: `"${not.title}" 게시글을 영구 삭제하시겠습니까?`,
                    confirmLabel: '삭제',
                    danger: true,
                    onConfirm: async () => {
                      await firestoreService.deleteNotice(not.id, not.title);
                      await onReload();
                      onToast('success', '공지사항이 삭제되었습니다.');
                    },
                  })
                }
                className="rounded-xs border border-[#8C2B22]/50 p-1.5 text-[#8C2B22]"
                title="삭제"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
};
