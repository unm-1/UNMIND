import React, {useEffect, useMemo, useRef, useState} from 'react';
import {
  AlertCircle,
  ArrowLeft,
  CheckCircle2,
  ChevronDown,
  Disc3,
  ExternalLink,
  FileText,
  ImagePlus,
  ListMusic,
  Loader2,
  MessageSquareReply,
  Pause,
  Play,
  Repeat,
  Repeat1,
  Send,
  ShieldCheck,
  SkipBack,
  SkipForward,
  Volume2,
  X,
} from 'lucide-react';
import type {
  AssetSlot,
  FaqItem,
  NoticeItem,
  RadioRepeatMode,
  RadioTrack,
  SiteBrandConfig,
  WorkItem,
} from '../../types/cafe';
import {SafeMarkdown} from '../common/SafeMarkdown';
import {MarkdownComposer} from '../common/MarkdownComposer';
import {ALL_OST_PLAYLIST_KEY, buildOstPlaylistGroups} from '../../utils/ostPlaylists';
import {sanitizeCatalogUrl} from '../../utils/workCatalog';
import {recordPostView} from '../../services/viewCountService';
import {BrandLogoEmblem} from '../common/BrandLogoEmblem';
import {SafeImage} from '../common/SafeImage';
import {
  PixelLetterBox,
  PixelNoticeBoard,
  PixelTurntable,
} from '../pixel/PixelSprites';

interface NoticeBoardPageProps {
  notices: NoticeItem[];
  boardEnabled?: boolean;
  visitorPostingEnabled?: boolean;
  onOpenLetterBox?: () => void;
}

export const NoticeBoardPage: React.FC<NoticeBoardPageProps> = ({
  notices,
  boardEnabled = true,
  visitorPostingEnabled = false,
  onOpenLetterBox,
}) => {
  const [category, setCategory] = useState<'전체' | NoticeItem['category']>('전체');
  const filtered = notices.filter((n) => (category === '전체' ? true : n.category === category));

  useEffect(() => {
    if (!boardEnabled) return;
    filtered.slice(0, 15).forEach((n) => recordPostView('notice', n.id));
  }, [boardEnabled, filtered]);

  if (!boardEnabled) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-12 text-center">
        <PixelNoticeBoard className="mx-auto h-12 w-12" />
        <h1 className="mt-4 text-xl font-bold text-[#302019] dark:text-[#F8EEDD]">
          공지사항 게시판 잠시 쉬어가는 중
        </h1>
        <p className="mt-2 text-sm text-[#302019]/80 dark:text-[#DCC3A3]">
          관리자가 게시판 공개 설정을 일시 중지했습니다. 곧 다시 열어두겠습니다.
        </p>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8 lg:py-10">
      <div className="flex flex-col justify-between gap-4 border-b border-[#DCC3A3] pb-6 md:flex-row md:items-end dark:border-[#4A3226]">
        <div className="flex items-start gap-4">
          <PixelNoticeBoard className="h-11 w-11 shrink-0" />
          <div>
            <p className="font-pixel text-xs font-semibold tracking-wider text-[#566B50] dark:text-[#96B78B]">
              NOTICE BOARD · CAFÉ PINBOARD
            </p>
            <h1 className="mt-1 text-2xl font-bold text-[#302019] sm:text-3xl dark:text-[#F8EEDD]">
              공지사항 게시판
            </h1>
            <p className="mt-2 text-sm text-[#302019]/80 dark:text-[#DCC3A3]">
              카페 운영 안내, 신규 작품 오픈 소식, 업데이트 일정을 확인하실 수 있습니다.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1 rounded-sm border border-[#DCC3A3] bg-[#F3E6D0] p-1 dark:border-[#4A3226] dark:bg-[#241711]">
          {(['전체', '운영 안내', '출시 공지', '이벤트', '방문자 방명록'] as const).map((cat) => (
            <button
              key={cat}
              type="button"
              onClick={() => setCategory(cat)}
              className={`rounded-xs px-3 py-1.5 text-xs font-medium whitespace-nowrap ${
                category === cat
                  ? 'bg-[#713D16] text-[#F8EEDD]'
                  : 'text-[#302019]/80 dark:text-[#DCC3A3]'
              }`}
            >
              {cat}
            </button>
          ))}
        </div>
      </div>

      {(visitorPostingEnabled || category === '방문자 방명록') && (
        <div className="mt-5 flex flex-wrap items-center justify-between gap-3 rounded-sm border border-[#AC7D55] bg-[#F3E6D0] px-4 py-3 text-xs text-[#302019] dark:border-[#6A4835] dark:bg-[#1B110C] dark:text-[#DCC3A3]">
          <span>
            {category === '방문자 방명록'
              ? '익명 우편함으로 보내주신 쪽지 중 관리자가 승인·공개한 글과 바리스타의 공개 답변만 표시됩니다.'
              : '스팸 및 보안 검증(Turnstile)을 거친 방문자 방명록/안부는 익명 우편함을 통해 접수되며 관리자 승인 후 공개됩니다.'}
          </span>
          {visitorPostingEnabled && onOpenLetterBox && (
            <button
              type="button"
              onClick={onOpenLetterBox}
              className="rounded-sm bg-[#713D16] px-3 py-1.5 font-semibold text-[#F8EEDD] hover:bg-[#5B3010] dark:bg-[#AC7D55] dark:text-[#1A100C]"
            >
              익명 우편함으로 남기기
            </button>
          )}
        </div>
      )}

      <div className="mt-8 grid grid-cols-1 gap-5 md:grid-cols-2">
        {filtered.length === 0 ? (
          <div className="col-span-full rounded-sm border border-[#DCC3A3] bg-[#FBF5EA] p-8 text-center text-sm text-[#713D16] dark:border-[#4A3226] dark:bg-[#241711] dark:text-[#DCC3A3]">
            선택한 분류에 등록된 게시물이 없습니다.
          </div>
        ) : (
          filtered.map((notice) => (
            <article
              key={notice.id}
              className="rounded-sm border border-[#DCC3A3] bg-[#FBF5EA] p-6 dark:border-[#4A3226] dark:bg-[#241711]"
            >
              <div className="flex items-center justify-between gap-2 text-xs text-[#713D16] dark:text-[#AC7D55]">
                <span>
                  {notice.category} · {notice.publishedAt}
                  {notice.authorName ? ` · ${notice.authorName}` : ''}
                </span>
                <span className="font-mono-tabular font-semibold">
                  {notice.isPinned ? `고정 · ${notice.pinCode}` : notice.pinCode}
                </span>
              </div>
              <h2 className="mt-2 text-lg font-bold text-[#302019] dark:text-[#F8EEDD]">
                {notice.title}
              </h2>
              <div className="mt-3 text-sm leading-relaxed text-[#302019]/85 dark:text-[#DCC3A3]">
                <SafeMarkdown
                  content={notice.content}
                  allowImages={!notice.isVisitorPost}
                />
              </div>
              {notice.adminReply && notice.adminReply.trim() && (
                <div className="mt-4 rounded-sm border border-[#566B50]/45 bg-[#F3E6D0] p-3.5 dark:border-[#96B78B]/35 dark:bg-[#1B110C]">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-semibold text-[#3F5739] dark:text-[#96B78B]">
                    <span className="inline-flex items-center gap-1.5 font-pixel tracking-wider">
                      <MessageSquareReply className="h-3.5 w-3.5" />
                      <span>BARISTA&apos;S REPLY</span>
                    </span>
                    {notice.adminRepliedAt && (
                      <span className="font-mono-tabular opacity-85">
                        {notice.adminRepliedAt}
                      </span>
                    )}
                  </div>
                  <div className="mt-2 text-xs leading-relaxed text-[#302019]/90 sm:text-sm dark:text-[#F8EEDD]/90">
                    <SafeMarkdown content={notice.adminReply} allowImages={false} />
                  </div>
                </div>
              )}
            </article>
          ))
        )}
      </div>
    </div>
  );
};

interface TurnstileApi {
  render: (
    container: HTMLElement,
    options: {
      sitekey: string;
      action?: string;
      theme?: 'light' | 'dark' | 'auto';
      callback?: (token: string) => void;
      'expired-callback'?: () => void;
      'error-callback'?: (errorCode?: string) => void;
    }
  ) => string;
  reset: (widgetId?: string) => void;
  remove: (widgetId?: string) => void;
}

declare global {
  interface Window {
    turnstile?: TurnstileApi;
  }
}

interface LetterServerStatus {
  loading: boolean;
  configured: boolean;
  acceptingLetters: boolean;
  allowAttachments: boolean;
  limits?: {
    intervalSeconds: number;
    dailyPerIpLimit: number;
    dailyGlobalLimit: number;
    maxAttachments?: number;
    maxAttachmentBytes?: number;
  };
}

interface PendingFanartFile {
  id: string;
  file: File;
  previewUrl: string;
}

const FANART_MAX_COUNT = 3;
const FANART_MAX_BYTES = 5 * 1024 * 1024;
const FANART_ALLOWED_EXT_REGEX = /\.(jpg|jpeg|png|webp)$/i;
const FANART_ALLOWED_MIMES = new Set(['image/jpeg', 'image/png', 'image/webp']);

function formatFanartSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function makeClientRequestId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID().replace(/[^a-zA-Z0-9_-]/g, '');
  }
  return `req_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 12)}`;
}

interface LetterBoxPageProps {
  brand: SiteBrandConfig;
  lettersEnabled?: boolean;
  forbiddenNoticeOverride?: string;
  onDirtyChange?: (dirty: boolean) => void;
}

export const LetterBoxPage: React.FC<LetterBoxPageProps> = ({
  brand,
  lettersEnabled = false,
  forbiddenNoticeOverride,
  onDirtyChange,
}) => {
  const [senderNick, setSenderNick] = useState('');
  const [topic, setTopic] = useState('작품 감상');
  const [message, setMessage] = useState('');
  const [turnstileToken, setTurnstileToken] = useState('');
  const [turnstileLoadError, setTurnstileLoadError] = useState(false);
  const [turnstileErrorCode, setTurnstileErrorCode] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [uploadProgress, setUploadProgress] = useState<number | null>(null);
  const [pendingFiles, setPendingFiles] = useState<PendingFanartFile[]>([]);
  const [attachmentNotice, setAttachmentNotice] = useState<string | null>(null);
  const [submitFeedback, setSubmitFeedback] = useState<{
    kind: 'success' | 'error';
    text: string;
  } | null>(null);
  const [clientRequestId, setClientRequestId] = useState<string>(() => makeClientRequestId());

  const [serverStatus, setServerStatus] = useState<LetterServerStatus>({
    loading: true,
    configured: false,
    acceptingLetters: false,
    allowAttachments: false,
  });

  const turnstileContainerRef = useRef<HTMLDivElement | null>(null);
  const turnstileWidgetIdRef = useRef<string | null>(null);
  const fanartInputRef = useRef<HTMLInputElement | null>(null);
  const pendingFilesRef = useRef<PendingFanartFile[]>([]);
  useEffect(() => {
    pendingFilesRef.current = pendingFiles;
  }, [pendingFiles]);
  useEffect(() => {
    return () => {
      pendingFilesRef.current.forEach((pf) => URL.revokeObjectURL(pf.previewUrl));
    };
  }, []);

  const hasUnsavedDraft =
    message.trim().length > 0 ||
    pendingFiles.length > 0 ||
    (senderNick.trim().length > 0 && submitFeedback?.kind !== 'success');

  useEffect(() => {
    onDirtyChange?.(hasUnsavedDraft);
  }, [hasUnsavedDraft, onDirtyChange]);

  useEffect(() => {
    return () => {
      onDirtyChange?.(false);
    };
  }, [onDirtyChange]);

  const turnstileSiteKey = (import.meta.env.VITE_TURNSTILE_SITE_KEY ?? '')
    .trim()
    .replace(/^['"]|['"]$/g, '')
    .trim();

  useEffect(() => {
    let cancelled = false;
    const checkServerStatus = async () => {
      try {
        const res = await fetch('/api/letters', {
          method: 'GET',
          headers: {Accept: 'application/json'},
        });
        if (!res.ok) {
          if (!cancelled) {
            setServerStatus({
              loading: false,
              configured: false,
              acceptingLetters: false,
              allowAttachments: false,
            });
          }
          return;
        }
        const data = (await res.json()) as {
          configured?: boolean;
          acceptingLetters?: boolean;
          allowAttachments?: boolean;
          limits?: LetterServerStatus['limits'];
        };
        if (!cancelled) {
          setServerStatus({
            loading: false,
            configured: Boolean(data.configured),
            acceptingLetters: Boolean(data.acceptingLetters),
            allowAttachments: Boolean(data.allowAttachments),
            limits: data.limits,
          });
        }
      } catch {
        if (!cancelled) {
          setServerStatus({
            loading: false,
            configured: false,
            acceptingLetters: false,
            allowAttachments: false,
          });
        }
      }
    };
    void checkServerStatus();
    return () => {
      cancelled = true;
    };
  }, []);

  const canSendLive =
    lettersEnabled &&
    !serverStatus.loading &&
    serverStatus.configured &&
    serverStatus.acceptingLetters &&
    Boolean(turnstileSiteKey);

  const canAttachFanart = canSendLive && serverStatus.allowAttachments;
  const maxAttachCount = serverStatus.limits?.maxAttachments ?? FANART_MAX_COUNT;
  const maxAttachBytes = serverStatus.limits?.maxAttachmentBytes ?? FANART_MAX_BYTES;

  const handleSelectFanartFiles = (fileList: FileList | null) => {
    if (!fileList || !canAttachFanart) return;
    setAttachmentNotice(null);
    const incoming = Array.from(fileList);
    if (incoming.length === 0) return;

    const currentCount = pendingFiles.length;
    const remainingSlots = Math.max(0, maxAttachCount - currentCount);
    if (remainingSlots <= 0) {
      setAttachmentNotice(`이미지는 쪽지당 최대 ${maxAttachCount}장까지 첨부할 수 있습니다.`);
      if (fanartInputRef.current) fanartInputRef.current.value = '';
      return;
    }

    const errors: string[] = [];
    const accepted: PendingFanartFile[] = [];

    for (const file of incoming) {
      if (accepted.length >= remainingSlots) {
        errors.push(`최대 ${maxAttachCount}장까지만 선택할 수 있어 초과 파일은 제외되었습니다.`);
        break;
      }
      const extOk = FANART_ALLOWED_EXT_REGEX.test(file.name);
      const mimeOk = !file.type || FANART_ALLOWED_MIMES.has(file.type.toLowerCase());
      if (!extOk || !mimeOk) {
        errors.push(`"${file.name}" — JPG·JPEG·PNG·WEBP 파일만 첨부할 수 있습니다.`);
        continue;
      }
      if (file.size <= 0) {
        errors.push(`"${file.name}" — 빈 파일은 첨부할 수 없습니다.`);
        continue;
      }
      if (file.size > maxAttachBytes) {
        errors.push(`"${file.name}" — 장당 최대 5MB까지만 첨부할 수 있습니다.`);
        continue;
      }
      accepted.push({
        id: `${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`,
        file,
        previewUrl: URL.createObjectURL(file),
      });
    }

    if (accepted.length > 0) {
      setPendingFiles((prev) => [...prev, ...accepted]);
    }
    if (errors.length > 0) {
      setAttachmentNotice(errors.join(' '));
    }
    if (fanartInputRef.current) {
      fanartInputRef.current.value = '';
    }
  };

  const handleRemovePendingFile = (id: string) => {
    setAttachmentNotice(null);
    setPendingFiles((prev) => {
      const target = prev.find((pf) => pf.id === id);
      if (target) URL.revokeObjectURL(target.previewUrl);
      return prev.filter((pf) => pf.id !== id);
    });
  };

  const clearPendingFiles = () => {
    setPendingFiles((prev) => {
      prev.forEach((pf) => URL.revokeObjectURL(pf.previewUrl));
      return [];
    });
    setAttachmentNotice(null);
  };

  useEffect(() => {
    if (!canSendLive || !turnstileContainerRef.current) {
      setTurnstileToken('');
      setTurnstileLoadError(false);
      setTurnstileErrorCode(null);
      return;
    }

    let cancelled = false;
    const handleScriptError = () => {
      if (!cancelled) {
        setTurnstileToken('');
        setTurnstileLoadError(true);
        setTurnstileErrorCode('SCRIPT_LOAD_FAILED');
      }
    };

    const renderWidget = () => {
      if (cancelled || !turnstileContainerRef.current || !window.turnstile) return;
      if (turnstileWidgetIdRef.current) {
        try {
          window.turnstile.remove(turnstileWidgetIdRef.current);
        } catch {
          // ignore remove errors
        }
        turnstileWidgetIdRef.current = null;
      }
      setTurnstileLoadError(false);
      setTurnstileErrorCode(null);
      turnstileContainerRef.current.innerHTML = '';
      try {
        turnstileWidgetIdRef.current = window.turnstile.render(turnstileContainerRef.current, {
          sitekey: turnstileSiteKey,
          action: 'submit_letter',
          theme: 'auto',
          callback: (token: string) => {
            if (!cancelled) {
              setTurnstileToken(token);
              setTurnstileLoadError(false);
              setTurnstileErrorCode(null);
            }
          },
          'expired-callback': () => {
            if (!cancelled) setTurnstileToken('');
          },
          'error-callback': (errorCode?: string) => {
            if (!cancelled) {
              const normalizedCode = errorCode ? String(errorCode).trim() : 'UNKNOWN';
              setTurnstileToken('');
              setTurnstileLoadError(true);
              setTurnstileErrorCode(normalizedCode || 'UNKNOWN');
            }
          },
        });
      } catch (err) {
        if (!cancelled) {
          setTurnstileToken('');
          setTurnstileLoadError(true);
          setTurnstileErrorCode(err instanceof Error && err.message ? err.message : 'RENDER_FAILED');
        }
      }
    };

    let attachedScript: HTMLScriptElement | null = null;
    if (window.turnstile) {
      renderWidget();
    } else {
      const existingScript = document.querySelector<HTMLScriptElement>(
        'script[data-turnstile-script="true"]'
      );
      if (existingScript) {
        attachedScript = existingScript;
        existingScript.addEventListener('load', renderWidget);
        existingScript.addEventListener('error', handleScriptError);
      } else {
        const script = document.createElement('script');
        script.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
        script.async = true;
        script.defer = true;
        script.dataset.turnstileScript = 'true';
        script.onload = renderWidget;
        script.onerror = handleScriptError;
        document.head.appendChild(script);
      }
    }

    return () => {
      cancelled = true;
      if (attachedScript) {
        attachedScript.removeEventListener('load', renderWidget);
        attachedScript.removeEventListener('error', handleScriptError);
      }
      if (turnstileWidgetIdRef.current && window.turnstile) {
        try {
          window.turnstile.remove(turnstileWidgetIdRef.current);
        } catch {
          // ignore cleanup errors
        }
        turnstileWidgetIdRef.current = null;
      }
    };
  }, [canSendLive, turnstileSiteKey]);

  const resetTurnstileWidget = () => {
    setTurnstileToken('');
    if (turnstileWidgetIdRef.current && window.turnstile) {
      try {
        window.turnstile.reset(turnstileWidgetIdRef.current);
      } catch {
        // ignore reset errors
      }
    }
  };

  const handleLetterSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canSendLive || submitting) return;

    const trimmedMsg = message.trim();
    if (!trimmedMsg) {
      setSubmitFeedback({kind: 'error', text: '쪽지 내용을 입력해 주세요.'});
      return;
    }
    if (Array.from(trimmedMsg).length > 1000) {
      setSubmitFeedback({kind: 'error', text: '쪽지는 최대 1,000자까지 작성할 수 있습니다.'});
      return;
    }
    if (!turnstileToken) {
      setSubmitFeedback({kind: 'error', text: '보안 확인(Turnstile)을 먼저 완료해 주세요.'});
      return;
    }

    setSubmitting(true);
    setUploadProgress(pendingFiles.length > 0 ? 0 : null);
    setSubmitFeedback(null);
    setAttachmentNotice(null);
    try {
      let ok = false;
      let data: {ok?: boolean; message?: string; error?: string} = {};

      if (pendingFiles.length > 0) {
        const formData = new FormData();
        formData.append('nickname', senderNick.trim());
        formData.append('topic', topic);
        formData.append('message', trimmedMsg);
        formData.append('turnstileToken', turnstileToken);
        formData.append('clientRequestId', clientRequestId);
        pendingFiles.forEach((pf) => {
          formData.append('attachments', pf.file, pf.file.name);
        });

        const xhrResult = await new Promise<{
          status: number;
          body: {ok?: boolean; message?: string; error?: string};
        }>((resolve, reject) => {
          const xhr = new XMLHttpRequest();
          xhr.open('POST', '/api/letters');
          xhr.upload.onprogress = (ev) => {
            if (ev.lengthComputable && ev.total > 0) {
              setUploadProgress(Math.min(99, Math.round((ev.loaded / ev.total) * 100)));
            }
          };
          xhr.onload = () => {
            let parsed: {ok?: boolean; message?: string; error?: string} = {};
            try {
              parsed = JSON.parse(xhr.responseText || '{}') as {
                ok?: boolean;
                message?: string;
                error?: string;
              };
            } catch {
              parsed = {};
            }
            resolve({status: xhr.status, body: parsed});
          };
          xhr.onerror = () => reject(new Error('network_error'));
          xhr.send(formData);
        });

        ok = xhrResult.status >= 200 && xhrResult.status < 300 && Boolean(xhrResult.body.ok);
        data = xhrResult.body;
        setUploadProgress(ok ? 100 : null);
      } else {
        const res = await fetch('/api/letters', {
          method: 'POST',
          headers: {'Content-Type': 'application/json'},
          body: JSON.stringify({
            nickname: senderNick.trim(),
            topic,
            message: trimmedMsg,
            turnstileToken,
            clientRequestId,
          }),
        });
        data = (await res.json().catch(() => ({}))) as {
          ok?: boolean;
          message?: string;
          error?: string;
        };
        ok = res.ok && Boolean(data.ok);
      }

      if (!ok) {
        setSubmitFeedback({
          kind: 'error',
          text: data.error || '쪽지를 전송하지 못했습니다. 잠시 후 다시 시도해 주세요.',
        });
        resetTurnstileWidget();
        return;
      }

      setMessage('');
      clearPendingFiles();
      setClientRequestId(makeClientRequestId());
      resetTurnstileWidget();
      setSubmitFeedback({
        kind: 'success',
        text: data.message || '익명 쪽지가 바리스타의 우편함에 안전하게 전달되었습니다.',
      });
    } catch {
      setSubmitFeedback({
        kind: 'error',
        text: '네트워크 오류로 전송에 실패했습니다. 잠시 후 다시 시도해 주세요.',
      });
      resetTurnstileWidget();
    } finally {
      setSubmitting(false);
      window.setTimeout(() => setUploadProgress(null), 600);
    }
  };

  const activeForbiddenNotice =
    forbiddenNoticeOverride ||
    '욕설·비방·개인정보(연락처/실명)·불법 홍보·스팸 도배는 사전 통보 없이 차단 및 삭제될 수 있습니다.';

  const statusHeading = !lettersEnabled
    ? '익명 쪽지 수신 일시 중단'
    : serverStatus.loading
      ? '우편함 서버 연결 확인 중'
      : !serverStatus.configured || !turnstileSiteKey
        ? '보안 환경 설정 대기 중'
        : !serverStatus.acceptingLetters
          ? '익명 쪽지 수신 일시 중단'
          : '보안 우편함 정상 운영 중';

  const statusDescription = !lettersEnabled
    ? '현재 관리자가 익명 쪽지 수신을 잠시 중단해 두었습니다.'
    : serverStatus.loading
      ? '우편함 서버 및 보안 검증 연결 상태를 확인하고 있습니다.'
      : !serverStatus.configured || !turnstileSiteKey
        ? '서버 보안 키 또는 환경 설정이 완료되기 전까지 공개 쪽지 전송이 안전하게 비활성화되어 있습니다.'
        : !serverStatus.acceptingLetters
          ? '관리자 보안 검증 완료 후 공개 수신이 활성화될 때까지 전송이 일시 중단되어 있습니다.'
          : `Cloudflare Turnstile 보안 검증이 적용되며, 연속 도배 방지를 위해 ${
              serverStatus.limits?.intervalSeconds ?? 60
            }초 간격 및 1일 ${serverStatus.limits?.dailyPerIpLimit ?? 5}건 제한이 적용됩니다.`;

  return (
    <div className="mx-auto max-w-5xl px-4 py-8 sm:px-6 lg:px-8 lg:py-10">
      <div className="grid grid-cols-1 gap-8 md:grid-cols-12">
        {/* Left Info */}
        <div className="rounded-sm border border-[#DCC3A3] bg-[#FBF5EA] p-6 md:col-span-5 dark:border-[#4A3226] dark:bg-[#241711]">
          <div className="flex items-center gap-3 border-b border-[#DCC3A3] pb-4 dark:border-[#4A3226]">
            <PixelLetterBox className="h-12 w-12 shrink-0" />
            <div>
              <p className="font-pixel text-xs font-semibold text-[#713D16] dark:text-[#AC7D55]">
                LETTER BOX
              </p>
              <h1 className="text-xl font-bold text-[#302019] dark:text-[#F8EEDD]">
                {brand.letterRecipient}
              </h1>
            </div>
          </div>

          <p className="mt-4 text-sm leading-relaxed text-[#302019]/85 dark:text-[#DCC3A3]">
            UNMIND COFFEE의 바리스타에게 전하고 싶은 감상, 응원, 또는 바라는 메뉴 이야기를 익명으로 남기는 우편함입니다.
          </p>

          <div className="mt-4 rounded-sm border border-[#DCC3A3] bg-[#F8EEDD] p-3.5 text-xs leading-relaxed text-[#302019] dark:border-[#4A3226] dark:bg-[#1B110C] dark:text-[#DCC3A3]">
            <p className="flex items-center gap-1.5 font-semibold text-[#713D16] dark:text-[#AC7D55]">
              <ShieldCheck className="h-3.5 w-3.5" />
              <span>이용 및 금지 안내</span>
            </p>
            <p className="mt-1">{activeForbiddenNotice}</p>
            <p className="mt-1.5 text-[11px] opacity-80">
              • 최대 1,000자 (마크다운 형식 지원)
            </p>
          </div>

          <div className="mt-4 rounded-sm border border-[#AC7D55] bg-[#F3E6D0] p-4 text-xs leading-relaxed text-[#302019] dark:border-[#6A4835] dark:bg-[#1B110C] dark:text-[#DCC3A3]">
            <p className="flex items-center gap-1.5 font-semibold text-[#713D16] dark:text-[#AC7D55]">
              {canSendLive ? (
                <ShieldCheck className="h-4 w-4 shrink-0 text-[#566B50] dark:text-[#96B78B]" />
              ) : (
                <AlertCircle className="h-4 w-4 shrink-0" />
              )}
              <span>{statusHeading}</span>
            </p>
            <p className="mt-1">{statusDescription}</p>
          </div>
        </div>

        {/* Right Letter Composer */}
        <div className="rounded-sm border border-[#DCC3A3] bg-[#FBF5EA] p-6 sm:p-8 md:col-span-7 dark:border-[#4A3226] dark:bg-[#241711]">
          <p className="font-pixel text-lg font-bold text-[#713D16] dark:text-[#AC7D55]">
            {brand.letterRecipient},
          </p>

          <form onSubmit={handleLetterSubmit} className="mt-4 space-y-4">
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label
                  htmlFor="letter-topic"
                  className="block text-xs font-semibold text-[#302019] dark:text-[#DCC3A3]"
                >
                  편지 주제
                </label>
                <select
                  id="letter-topic"
                  value={topic}
                  onChange={(e) => setTopic(e.target.value)}
                  className="mt-1.5 w-full rounded-sm border border-[#DCC3A3] bg-[#F8EEDD] px-3 py-2.5 text-sm text-[#302019] focus:border-[#713D16] focus:outline-none dark:border-[#4A3226] dark:bg-[#1B110C] dark:text-[#F8EEDD]"
                >
                  <option value="작품 감상">작품 감상</option>
                  <option value="바리스타에게 응원">바리스타에게 응원</option>
                  <option value="희망 메뉴 / 장르 제안">희망 메뉴 / 장르 제안</option>
                  <option value="기타 문의">기타 문의</option>
                </select>
              </div>
              <div>
                <label
                  htmlFor="letter-nick"
                  className="block text-xs font-semibold text-[#302019] dark:text-[#DCC3A3]"
                >
                  보내는 손님 별칭 (선택, 최대 32자)
                </label>
                <input
                  id="letter-nick"
                  type="text"
                  maxLength={32}
                  value={senderNick}
                  onChange={(e) => setSenderNick(e.target.value)}
                  placeholder="익명의 단골 손님"
                  className="mt-1.5 w-full rounded-sm border border-[#DCC3A3] bg-[#F8EEDD] px-3 py-2.5 text-sm text-[#302019] placeholder:text-[#713D16]/50 focus:border-[#713D16] focus:outline-none dark:border-[#4A3226] dark:bg-[#1B110C] dark:text-[#F8EEDD]"
                />
              </div>
            </div>

            <MarkdownComposer
              id="letter-body"
              label="편지 내용 (마크다운)"
              rows={8}
              maxLength={1000}
              value={message}
              onChange={setMessage}
              allowBlockquote
              allowImagesInPreview
              placeholder="마음에 남았던 장면이나 바리스타에게 전하고 싶은 이야기를 적어주세요."
            />

            {canAttachFanart && (
              <div className="space-y-2.5 rounded-sm border border-[#DCC3A3] bg-[#F8EEDD] p-3.5 dark:border-[#4A3226] dark:bg-[#1B110C]">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <input
                      ref={fanartInputRef}
                      type="file"
                      accept=".jpg,.jpeg,.png,.webp,image/jpeg,image/png,image/webp"
                      multiple
                      disabled={submitting || pendingFiles.length >= maxAttachCount}
                      onChange={(e) => handleSelectFanartFiles(e.target.files)}
                      className="hidden"
                      aria-hidden="true"
                      tabIndex={-1}
                    />
                    <button
                      type="button"
                      disabled={submitting || pendingFiles.length >= maxAttachCount}
                      onClick={() => fanartInputRef.current?.click()}
                      className="inline-flex items-center gap-1.5 rounded-sm border border-[#713D16]/60 bg-[#FBF5EA] px-3 py-1.5 text-xs font-semibold text-[#713D16] transition-colors hover:bg-[#713D16] hover:text-[#F8EEDD] disabled:cursor-not-allowed disabled:opacity-50 dark:border-[#AC7D55]/60 dark:bg-[#241711] dark:text-[#F5DFA4] dark:hover:bg-[#AC7D55] dark:hover:text-[#1A100C]"
                    >
                      <ImagePlus className="h-3.5 w-3.5" />
                      <span>이미지 첨부 ({pendingFiles.length}/{maxAttachCount})</span>
                    </button>
                    <span className="text-[11px] text-[#713D16]/85 dark:text-[#DCC3A3]/80">
                      팬아트 첨부 가능 · 최대 3장 / 장당 5MB
                    </span>
                  </div>
                </div>

                {attachmentNotice && (
                  <p className="text-[11px] text-[#8C2B22] dark:text-[#F4ACA4]" role="alert">
                    {attachmentNotice}
                  </p>
                )}

                {pendingFiles.length > 0 && (
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                    {pendingFiles.map((pf) => (
                      <div
                        key={pf.id}
                        className="relative overflow-hidden rounded-sm border border-[#DCC3A3] bg-[#FBF5EA] dark:border-[#4A3226] dark:bg-[#241711]"
                      >
                        <img
                          src={pf.previewUrl}
                          alt={pf.file.name}
                          className="h-24 w-full object-cover"
                        />
                        <button
                          type="button"
                          disabled={submitting}
                          onClick={() => handleRemovePendingFile(pf.id)}
                          aria-label={`${pf.file.name} 첨부 취소`}
                          className="absolute right-1 top-1 rounded-xs bg-[#1A100C]/80 p-1 text-[#F8EEDD] hover:bg-[#8C2B22] disabled:opacity-50"
                        >
                          <X className="h-3 w-3" />
                        </button>
                        <div className="px-2 py-1.5 text-[10px]">
                          <p className="truncate font-semibold text-[#302019] dark:text-[#F8EEDD]">
                            {pf.file.name}
                          </p>
                          <p className="font-mono-tabular text-[#713D16]/80 dark:text-[#AC7D55]">
                            {formatFanartSize(pf.file.size)}
                          </p>
                        </div>
                      </div>
                    ))}
                  </div>
                )}

                {uploadProgress !== null && (
                  <div className="space-y-1">
                    <div className="flex items-center justify-between text-[11px] font-semibold text-[#713D16] dark:text-[#F5DFA4]">
                      <span className="inline-flex items-center gap-1">
                        <Loader2 className="h-3 w-3 animate-spin" />
                        <span>이미지 업로드 중...</span>
                      </span>
                      <span className="font-mono-tabular">{uploadProgress}%</span>
                    </div>
                    <div className="h-1.5 w-full overflow-hidden rounded-xs bg-[#DCC3A3] dark:bg-[#3A251B]">
                      <div
                        className="h-full bg-[#713D16] transition-all duration-150 dark:bg-[#AC7D55]"
                        style={{width: `${uploadProgress}%`}}
                      />
                    </div>
                  </div>
                )}
              </div>
            )}

            {canSendLive && (
              <div className="rounded-sm border border-[#DCC3A3] bg-[#F8EEDD] p-3 dark:border-[#4A3226] dark:bg-[#1B110C]">
                <div ref={turnstileContainerRef} className="min-h-[65px]" />
                {turnstileLoadError && (
                  <p className="mt-1.5 text-[11px] text-[#8C2B22] dark:text-[#F4ACA4]">
                    보안 위젯을 불러오지 못했습니다.
                    {turnstileErrorCode ? ` (오류 코드: ${turnstileErrorCode})` : ''}{' '}
                    브라우저 차단 확장 프로그램, 사이트 키 또는 도메인 설정을 확인해 주세요.
                  </p>
                )}
              </div>
            )}

            {submitFeedback && (
              <div
                role="status"
                className={`flex items-start gap-2 rounded-sm border p-3 text-xs ${
                  submitFeedback.kind === 'success'
                    ? 'border-[#566B50] bg-[#566B50]/10 text-[#302019] dark:text-[#F8EEDD]'
                    : 'border-[#B4463C] bg-[#B4463C]/10 text-[#8C2B22] dark:text-[#F4ACA4]'
                }`}
              >
                {submitFeedback.kind === 'success' ? (
                  <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[#566B50] dark:text-[#96B78B]" />
                ) : (
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                )}
                <span>{submitFeedback.text}</span>
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
              <span className="text-xs text-[#713D16]/80 dark:text-[#DCC3A3]/75">
                {canSendLive
                  ? 'Turnstile 인증 완료 후 전송할 수 있습니다'
                  : statusHeading}
              </span>
              <button
                type="submit"
                disabled={!canSendLive || submitting || !message.trim() || !turnstileToken}
                className={`inline-flex items-center gap-2 rounded-sm bg-[#713D16] px-5 py-2.5 text-xs font-semibold text-[#F8EEDD] transition-colors dark:bg-[#AC7D55] dark:text-[#1A100C] ${
                  !canSendLive || submitting || !message.trim() || !turnstileToken
                    ? 'cursor-not-allowed opacity-50'
                    : 'hover:bg-[#5B3010] dark:hover:bg-[#BE8F67]'
                }`}
              >
                <Send className="h-3.5 w-3.5" />
                <span>
                  {!canSendLive
                    ? '전송 비활성화'
                    : submitting
                      ? '전송 중...'
                      : '바리스타에게 쪽지 보내기'}
                </span>
              </button>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
};

function formatAudioClock(sec: number): string {
  if (!Number.isFinite(sec) || sec < 0) return '00:00';
  const total = Math.floor(sec);
  const mins = Math.floor(total / 60);
  const rem = total % 60;
  return `${String(mins).padStart(2, '0')}:${String(rem).padStart(2, '0')}`;
}

interface CafeRadioPageProps {
  tracks: RadioTrack[];
  works?: WorkItem[];
  assets?: Record<string, AssetSlot>;
  activeTrackId: string;
  activePlaylistKey: string;
  isPlaying: boolean;
  repeatMode: RadioRepeatMode;
  currentTime: number;
  duration: number;
  volume: number;
  turntableSrc?: string;
  radioEnabled?: boolean;
  onTogglePlay: () => void;
  onSelectTrack: (trackId: string, playlistKey?: string) => void;
  onPlayPlaylist: (playlistKey: string) => void;
  onPrevTrack: () => void;
  onNextTrack: () => void;
  onToggleRepeatMode: () => void;
  onSeek: (seconds: number, autoPlay?: boolean) => void;
  onChangeVolume: (val: number) => void;
}

export const CafeRadioPage: React.FC<CafeRadioPageProps> = ({
  tracks,
  works = [],
  assets = {},
  activeTrackId,
  activePlaylistKey,
  isPlaying,
  repeatMode,
  currentTime,
  duration,
  volume,
  turntableSrc,
  radioEnabled = true,
  onTogglePlay,
  onSelectTrack,
  onPlayPlaylist,
  onPrevTrack,
  onNextTrack,
  onToggleRepeatMode,
  onSeek,
  onChangeVolume,
}) => {
  const [showLyrics, setShowLyrics] = useState(true);
  const [selectedPlaylistKey, setSelectedPlaylistKey] = useState<string | null>(() =>
    activePlaylistKey && activePlaylistKey !== ALL_OST_PLAYLIST_KEY ? activePlaylistKey : null
  );
  const activeLyricRef = useRef<HTMLButtonElement | null>(null);

  const activeTrack = tracks.find((t) => t.id === activeTrackId) || tracks[0];

  const playlistGroups = useMemo(
    () => buildOstPlaylistGroups(tracks, works, assets),
    [tracks, works, assets]
  );

  const activePlaylistGroup = useMemo(
    () => playlistGroups.find((g) => g.key === activePlaylistKey) ?? null,
    [playlistGroups, activePlaylistKey]
  );

  const viewedPlaylistGroup = useMemo(() => {
    if (!selectedPlaylistKey || selectedPlaylistKey === ALL_OST_PLAYLIST_KEY) return null;
    return playlistGroups.find((g) => g.key === selectedPlaylistKey) ?? null;
  }, [playlistGroups, selectedPlaylistKey]);

  const filteredTracks = useMemo(() => {
    if (!selectedPlaylistKey || selectedPlaylistKey === ALL_OST_PLAYLIST_KEY) return tracks;
    return viewedPlaylistGroup?.tracks ?? tracks;
  }, [tracks, selectedPlaylistKey, viewedPlaylistGroup]);

  const isViewingPlaylist = selectedPlaylistKey !== null;
  const isPlayingViewedPlaylist =
    selectedPlaylistKey !== null && activePlaylistKey === selectedPlaylistKey;

  const activeLyricIndex = useMemo(() => {
    if (!activeTrack?.lyrics.length) return -1;
    let found = -1;
    for (let i = 0; i < activeTrack.lyrics.length; i++) {
      if (currentTime >= activeTrack.lyrics[i][0]) {
        found = i;
      } else {
        break;
      }
    }
    return found;
  }, [activeTrack, currentTime]);

  useEffect(() => {
    if (showLyrics && activeLyricRef.current) {
      activeLyricRef.current.scrollIntoView({block: 'nearest', behavior: 'smooth'});
    }
  }, [activeLyricIndex, showLyrics]);

  if (!radioEnabled) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-12 text-center">
        <PixelTurntable src={turntableSrc} className="mx-auto h-16 w-16" isPlaying={false} />
        <h1 className="mt-4 text-xl font-bold text-[#302019] dark:text-[#F8EEDD]">
          CAFÉ RADIO 점검 중
        </h1>
        <p className="mt-2 text-sm text-[#302019]/80 dark:text-[#DCC3A3]">
          관리자가 현재 라디오 기능을 일시 중지해 두었습니다.
        </p>
      </div>
    );
  }

  if (!activeTrack) {
    return (
      <div className="mx-auto max-w-4xl px-4 py-12 text-center text-sm text-[#713D16] dark:text-[#DCC3A3]">
        현재 공개된 OST 트랙이 없습니다.
      </div>
    );
  }

  const effectiveDuration =
    duration > 0
      ? duration
      : activeTrack.lyrics.length > 0
        ? activeTrack.lyrics[activeTrack.lyrics.length - 1][0] + 15
        : 180;

  return (
    <div className="mx-auto max-w-6xl px-4 py-6 sm:px-6 lg:px-8">
      {/* Main Radio Deck */}
      <div className="rounded-sm border border-[#4A3226] bg-[#302019] p-5 text-[#F8EEDD] sm:p-7 dark:bg-[#1B110C]">
        <div className="grid grid-cols-1 items-center gap-6 md:grid-cols-12">
          <div className="flex flex-col items-center justify-center rounded-sm border border-[#4A3226] bg-[#241711] p-5 md:col-span-4">
            {activeTrack.coverUrl ? (
              <img
                src={activeTrack.coverUrl}
                alt={`${activeTrack.title} 앨범 커버`}
                loading="lazy"
                referrerPolicy="no-referrer"
                className="h-28 w-28 rounded-sm border border-[#5E4132] object-cover"
              />
            ) : (
              <PixelTurntable src={turntableSrc} className="h-28 w-28" isPlaying={isPlaying} />
            )}
            <p className="mt-3 font-mono-tabular text-[11px] text-[#AC7D55]">
              {isPlaying ? 'NOW PLAYING · MP3 STREAM' : 'GRAMOPHONE READY'}
            </p>
            <p className="mt-1 text-center font-mono-tabular text-[11px] text-[#DCC3A3]/80">
              {repeatMode === 'one'
                ? '1곡 반복 재생 중'
                : activePlaylistGroup
                  ? `${activePlaylistGroup.title} 반복 재생`
                  : '전체 OST 순환 반복'}
            </p>
          </div>

          <div className="md:col-span-8">
            <p className="font-pixel text-xs tracking-wider text-[#AC7D55]">
              CAFÉ RADIO · {activeTrack.project} · {activeTrack.artist || activeTrack.character}
              {activeTrack.latin ? ` (${activeTrack.latin})` : ''}
            </p>
            <h1 className="mt-1 font-pixel text-2xl font-bold sm:text-3xl">
              {activeTrack.title}
            </h1>

            {/* Live Synced Current Lyric Bar */}
            {activeTrack.lyrics.length > 0 && (
              <div className="mt-3 rounded-xs border border-[#4A3226] bg-[#221510] px-3.5 py-2.5 text-xs">
                {activeLyricIndex >= 0 ? (
                  <>
                    <p className="font-medium text-[#F5DFA4]">
                      {activeTrack.lyrics[activeLyricIndex][1]}
                    </p>
                    <p className="mt-0.5 text-[#DCC3A3]">
                      {activeTrack.lyrics[activeLyricIndex][2]}
                    </p>
                  </>
                ) : (
                  <p className="text-[#DCC3A3]/75">
                    재생 버튼을 누르면 시간 동기화 가사가 표시됩니다. ({activeTrack.lyrics.length}줄)
                  </p>
                )}
              </div>
            )}

            {/* Progress Seek Bar */}
            <div className="mt-4">
              <input
                type="range"
                min={0}
                max={effectiveDuration}
                step={0.5}
                value={Math.min(currentTime, effectiveDuration)}
                onChange={(e) => onSeek(parseFloat(e.target.value))}
                aria-label="재생 위치 이동"
                className="w-full cursor-pointer accent-[#AC7D55]"
              />
              <div className="mt-1 flex items-center justify-between font-mono-tabular text-[11px] text-[#DCC3A3]">
                <span>{formatAudioClock(currentTime)}</span>
                <span>{formatAudioClock(duration)}</span>
              </div>
            </div>

            {/* Playback & Repeat & Lyrics Controls */}
            <div className="mt-4 flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                onClick={onPrevTrack}
                className="inline-flex h-10 w-10 items-center justify-center rounded-sm border border-[#5E4132] bg-[#241711] text-[#F8EEDD] transition-colors hover:border-[#AC7D55]"
                aria-label="이전 곡"
                title="이전 곡"
              >
                <SkipBack className="h-4 w-4" />
              </button>

              <button
                type="button"
                onClick={onTogglePlay}
                className="inline-flex h-10 items-center gap-2 rounded-sm bg-[#AC7D55] px-5 text-xs font-bold text-[#1A100C] transition-colors hover:bg-[#BE8F67]"
              >
                {isPlaying ? (
                  <>
                    <Pause className="h-4 w-4" />
                    <span>일시정지</span>
                  </>
                ) : (
                  <>
                    <Play className="h-4 w-4" />
                    <span>노래 재생하기</span>
                  </>
                )}
              </button>

              <button
                type="button"
                onClick={onNextTrack}
                className="inline-flex h-10 w-10 items-center justify-center rounded-sm border border-[#5E4132] bg-[#241711] text-[#F8EEDD] transition-colors hover:border-[#AC7D55]"
                aria-label="다음 곡"
                title="다음 곡"
              >
                <SkipForward className="h-4 w-4" />
              </button>

              {/* Repeat Mode Toggle: 현재 플레이리스트 반복 vs 1곡 반복 */}
              <button
                type="button"
                onClick={onToggleRepeatMode}
                className={`inline-flex h-10 items-center gap-1.5 rounded-sm border px-3 text-xs font-semibold transition-colors ${
                  repeatMode === 'one'
                    ? 'border-[#F5DFA4] bg-[#713D16] text-[#F8EEDD]'
                    : 'border-[#5E4132] bg-[#241711] text-[#DCC3A3] hover:border-[#AC7D55]'
                }`}
                aria-label={
                  repeatMode === 'one'
                    ? '1곡 반복 중 (클릭 시 플레이리스트 반복)'
                    : activePlaylistGroup
                      ? `${activePlaylistGroup.title} 반복 중 (클릭 시 1곡 반복)`
                      : '전체 반복 중 (클릭 시 1곡 반복)'
                }
              >
                {repeatMode === 'one' ? (
                  <>
                    <Repeat1 className="h-4 w-4 text-[#F5DFA4]" />
                    <span>1곡 반복</span>
                  </>
                ) : (
                  <>
                    <Repeat className="h-4 w-4 text-[#AC7D55]" />
                    <span>{activePlaylistGroup ? '목록 반복' : '전체 반복'}</span>
                  </>
                )}
              </button>

              {/* Lyrics Panel Toggle */}
              <button
                type="button"
                onClick={() => setShowLyrics((prev) => !prev)}
                className={`inline-flex h-10 items-center gap-1.5 rounded-sm border px-3 text-xs font-semibold transition-colors ${
                  showLyrics
                    ? 'border-[#AC7D55] bg-[#566B50] text-[#F8EEDD]'
                    : 'border-[#5E4132] bg-[#241711] text-[#DCC3A3] hover:border-[#AC7D55]'
                }`}
              >
                <FileText className="h-4 w-4" />
                <span>{showLyrics ? '가사 닫기' : '가사 보기'}</span>
              </button>

              <label className="ml-auto flex items-center gap-2 text-xs text-[#DCC3A3]">
                <Volume2 className="h-4 w-4" />
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.05}
                  value={volume}
                  onChange={(e) => onChangeVolume(parseFloat(e.target.value))}
                  aria-label="볼륨 조절"
                  className="w-24 accent-[#AC7D55]"
                />
              </label>
            </div>
          </div>
        </div>
      </div>

      {/* Step 1: Work OST Playlist Album Grid */}
      {!isViewingPlaylist && (
        <section className="mt-6 space-y-4">
          <div className="flex flex-wrap items-end justify-between gap-2 border-b border-[#DCC3A3] pb-3 dark:border-[#4A3226]">
            <div>
              <h2 className="font-pixel text-base font-bold text-[#713D16] dark:text-[#AC7D55]">
                WORK OST · 작품별 플레이리스트
              </h2>
              <p className="mt-1 text-xs text-[#302019]/75 dark:text-[#DCC3A3]/75">
                작품을 선택해 들어가면 해당 작품 OST 목록만 따로 반복 재생할 수 있습니다.
              </p>
            </div>
            <span className="font-mono-tabular text-[11px] font-semibold text-[#713D16] dark:text-[#DCC3A3]">
              총 {playlistGroups.length}개 작품 · {tracks.length}곡
            </span>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {/* All OST Card */}
            <div
              className={`flex flex-col justify-between rounded-sm border p-4 transition-colors ${
                activePlaylistKey === ALL_OST_PLAYLIST_KEY
                  ? 'border-[#713D16] bg-[#F3E6D0] dark:border-[#AC7D55] dark:bg-[#2F1E16]'
                  : 'border-[#DCC3A3] bg-[#FBF5EA] hover:border-[#AC7D55] dark:border-[#4A3226] dark:bg-[#241711]'
              }`}
            >
              <button
                type="button"
                onClick={() => setSelectedPlaylistKey(ALL_OST_PLAYLIST_KEY)}
                className="flex items-start gap-3.5 text-left"
              >
                <div className="flex h-16 w-16 shrink-0 items-center justify-center rounded-sm border border-[#DCC3A3] bg-[#302019] text-[#F5DFA4] dark:border-[#4A3226]">
                  <ListMusic className="h-7 w-7" />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-1.5 text-[10px] font-semibold text-[#713D16] dark:text-[#AC7D55]">
                    <span>ALL TRACKS</span>
                    {activePlaylistKey === ALL_OST_PLAYLIST_KEY && isPlaying && (
                      <span className="rounded-xs bg-[#566B50] px-1.5 py-0.5 text-[#F8EEDD]">
                        재생 중
                      </span>
                    )}
                  </div>
                  <h3 className="mt-0.5 font-pixel text-base font-bold text-[#302019] dark:text-[#F8EEDD]">
                    전체 OST
                  </h3>
                  <p className="mt-0.5 text-xs text-[#302019]/75 dark:text-[#DCC3A3]/75">
                    모든 작품 트랙 모아듣기 · {tracks.length}곡
                  </p>
                </div>
              </button>

              <div className="mt-4 flex items-center gap-2 border-t border-dashed border-[#DCC3A3] pt-3 dark:border-[#4A3226]">
                <button
                  type="button"
                  onClick={() => setSelectedPlaylistKey(ALL_OST_PLAYLIST_KEY)}
                  className="flex-1 rounded-xs border border-[#713D16] px-2.5 py-1.5 text-xs font-semibold text-[#713D16] hover:bg-[#EFE3CE] dark:border-[#AC7D55] dark:text-[#F5DFA4] dark:hover:bg-[#302019]"
                >
                  목록 열기
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setSelectedPlaylistKey(ALL_OST_PLAYLIST_KEY);
                    onPlayPlaylist(ALL_OST_PLAYLIST_KEY);
                  }}
                  className="inline-flex items-center gap-1 rounded-xs bg-[#713D16] px-3 py-1.5 text-xs font-semibold text-[#F8EEDD] hover:bg-[#5B3010] dark:bg-[#AC7D55] dark:text-[#1A100C]"
                >
                  <Repeat className="h-3.5 w-3.5" />
                  <span>전체 반복</span>
                </button>
              </div>
            </div>

            {/* Per-Work OST Cards */}
            {playlistGroups.map((group) => {
              const isGroupActive = activePlaylistKey === group.key;
              return (
                <div
                  key={group.key}
                  className={`flex flex-col justify-between rounded-sm border p-4 transition-colors ${
                    isGroupActive
                      ? 'border-[#713D16] bg-[#F3E6D0] dark:border-[#AC7D55] dark:bg-[#2F1E16]'
                      : 'border-[#DCC3A3] bg-[#FBF5EA] hover:border-[#AC7D55] dark:border-[#4A3226] dark:bg-[#241711]'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => setSelectedPlaylistKey(group.key)}
                    className="flex items-start gap-3.5 text-left"
                  >
                    {group.coverUrl ? (
                      <SafeImage
                        src={group.coverUrl}
                        alt={`${group.title} OST 커버`}
                        fallbackTitle={group.title}
                        loading="lazy"
                        className="h-16 w-16 shrink-0 rounded-sm border border-[#DCC3A3] bg-[#EFE3CE] object-cover dark:border-[#4A3226]"
                      />
                    ) : (
                      <div className="flex h-16 w-16 shrink-0 items-center justify-center rounded-sm border border-[#DCC3A3] bg-[#302019] text-[#F5DFA4] dark:border-[#4A3226]">
                        <Disc3 className={`h-7 w-7 ${isGroupActive && isPlaying ? 'animate-spin' : ''}`} />
                      </div>
                    )}
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-1.5 text-[10px] font-semibold text-[#713D16] dark:text-[#AC7D55]">
                        <span>{group.workCode || 'OST ALBUM'}</span>
                        {isGroupActive && isPlaying && (
                          <span className="rounded-xs bg-[#566B50] px-1.5 py-0.5 text-[#F8EEDD]">
                            재생 중
                          </span>
                        )}
                      </div>
                      <h3 className="mt-0.5 truncate font-pixel text-base font-bold text-[#302019] dark:text-[#F8EEDD]">
                        {group.title}
                      </h3>
                      <p className="mt-0.5 truncate text-xs text-[#302019]/75 dark:text-[#DCC3A3]/75">
                        {group.koreanTitle ? `${group.koreanTitle} · ` : ''}
                        {group.tracks.length}곡
                      </p>
                    </div>
                  </button>

                  <div className="mt-4 flex items-center gap-2 border-t border-dashed border-[#DCC3A3] pt-3 dark:border-[#4A3226]">
                    <button
                      type="button"
                      onClick={() => setSelectedPlaylistKey(group.key)}
                      className="flex-1 rounded-xs border border-[#713D16] px-2.5 py-1.5 text-xs font-semibold text-[#713D16] hover:bg-[#EFE3CE] dark:border-[#AC7D55] dark:text-[#F5DFA4] dark:hover:bg-[#302019]"
                    >
                      들어가기
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedPlaylistKey(group.key);
                        onPlayPlaylist(group.key);
                      }}
                      className="inline-flex items-center gap-1 rounded-xs bg-[#713D16] px-3 py-1.5 text-xs font-semibold text-[#F8EEDD] hover:bg-[#5B3010] dark:bg-[#AC7D55] dark:text-[#1A100C]"
                    >
                      <Repeat className="h-3.5 w-3.5" />
                      <span>반복 듣기</span>
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* Step 2: Entered Playlist View (Lyrics + Tracklist scoped to chosen work) */}
      {isViewingPlaylist && (
        <div className="mt-6 space-y-5">
          {/* Selected Playlist Navigation & Repeat Header */}
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-sm border border-[#DCC3A3] bg-[#F3E6D0] p-4 dark:border-[#4A3226] dark:bg-[#241711]">
            <div className="flex min-w-0 items-center gap-3">
              <button
                type="button"
                onClick={() => setSelectedPlaylistKey(null)}
                className="inline-flex shrink-0 items-center gap-1 rounded-sm border border-[#713D16] bg-[#FBF5EA] px-2.5 py-1.5 text-xs font-semibold text-[#713D16] transition-colors hover:bg-[#EFE3CE] dark:border-[#AC7D55] dark:bg-[#1B110C] dark:text-[#F5DFA4]"
              >
                <ArrowLeft className="h-3.5 w-3.5" />
                <span>작품 목록</span>
              </button>
              <div className="min-w-0">
                <p className="font-mono-tabular text-[10px] font-semibold text-[#713D16] dark:text-[#AC7D55]">
                  {viewedPlaylistGroup
                    ? `${viewedPlaylistGroup.workCode || 'OST ALBUM'} · PLAYLIST`
                    : 'ALL TRACKS · PLAYLIST'}
                </p>
                <h2 className="truncate font-pixel text-base font-bold text-[#302019] sm:text-lg dark:text-[#F8EEDD]">
                  {viewedPlaylistGroup ? viewedPlaylistGroup.title : '전체 OST'} ({filteredTracks.length}곡)
                </h2>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {isPlayingViewedPlaylist ? (
                <button
                  type="button"
                  onClick={onToggleRepeatMode}
                  className={`inline-flex items-center gap-1.5 rounded-sm border px-3 py-1.5 text-xs font-semibold transition-colors ${
                    repeatMode === 'one'
                      ? 'border-[#713D16] bg-[#713D16] text-[#F8EEDD] dark:border-[#F5DFA4] dark:bg-[#713D16]'
                      : 'border-[#566B50] bg-[#566B50] text-[#F8EEDD]'
                  }`}
                >
                  {repeatMode === 'one' ? (
                    <>
                      <Repeat1 className="h-3.5 w-3.5" />
                      <span>1곡 반복 중</span>
                    </>
                  ) : (
                    <>
                      <Repeat className="h-3.5 w-3.5" />
                      <span>
                        {viewedPlaylistGroup ? '이 작품 목록 반복 중' : '전체 목록 반복 중'}
                      </span>
                    </>
                  )}
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => onPlayPlaylist(selectedPlaylistKey)}
                  className="inline-flex items-center gap-1.5 rounded-sm bg-[#713D16] px-3.5 py-1.5 text-xs font-semibold text-[#F8EEDD] hover:bg-[#5B3010] dark:bg-[#AC7D55] dark:text-[#1A100C]"
                >
                  <Repeat className="h-3.5 w-3.5" />
                  <span>이 목록 반복 재생</span>
                </button>
              )}
            </div>
          </div>

          <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
            {/* Lyrics Column */}
            {showLyrics && (
              <section className="rounded-sm border border-[#DCC3A3] bg-[#FBF5EA] p-5 lg:col-span-6 dark:border-[#4A3226] dark:bg-[#241711]">
                <div className="flex items-center justify-between border-b border-[#DCC3A3] pb-3 dark:border-[#4A3226]">
                  <div>
                    <p className="font-pixel text-[11px] font-bold text-[#713D16] dark:text-[#AC7D55]">
                      {activeTrack.lyrics.length > 0 ? 'SYNCED LYRICS · 가사 보기' : 'LYRICS · 일반 가사'}
                    </p>
                    <h2 className="mt-0.5 text-sm font-bold text-[#302019] dark:text-[#F8EEDD]">
                      {activeTrack.title} ({activeTrack.character})
                    </h2>
                  </div>
                  <span className="text-[11px] text-[#713D16]/75 dark:text-[#DCC3A3]/75">
                    {activeTrack.lyrics.length > 0 ? '가사 클릭 시 해당 구간 이동' : '텍스트 가사'}
                  </span>
                </div>

                <div className="mt-3 max-h-[380px] space-y-1.5 overflow-y-auto pr-1">
                  {activeTrack.lyrics.length > 0 ? (
                    activeTrack.lyrics.map(([ts, orig, ko], idx) => {
                      const isActive = idx === activeLyricIndex;
                      return (
                        <button
                          key={`${ts}-${idx}`}
                          ref={isActive ? activeLyricRef : undefined}
                          type="button"
                          onClick={() => onSeek(ts, true)}
                          className={`block w-full rounded-xs border px-3 py-2 text-left transition-colors ${
                            isActive
                              ? 'border-[#713D16] bg-[#F3E6D0] dark:border-[#AC7D55] dark:bg-[#3A251B]'
                              : 'border-transparent hover:border-[#DCC3A3] hover:bg-[#F8EEDD] dark:hover:border-[#4A3226] dark:hover:bg-[#1B110C]'
                          }`}
                        >
                          <div className="flex items-baseline justify-between gap-2">
                            <p
                              className={`text-xs font-semibold ${
                                isActive
                                  ? 'text-[#713D16] dark:text-[#F5DFA4]'
                                  : 'text-[#302019] dark:text-[#F8EEDD]'
                              }`}
                            >
                              {orig}
                            </p>
                            <span className="shrink-0 font-mono-tabular text-[10px] text-[#713D16]/65 dark:text-[#DCC3A3]/65">
                              {formatAudioClock(ts)}
                            </span>
                          </div>
                          <p
                            className={`mt-0.5 text-xs ${
                              isActive
                                ? 'font-medium text-[#302019] dark:text-[#F8EEDD]'
                                : 'text-[#302019]/75 dark:text-[#DCC3A3]/80'
                            }`}
                          >
                            {ko}
                          </p>
                        </button>
                      );
                    })
                  ) : activeTrack.plainLyrics || activeTrack.koreanLyrics ? (
                    <div className="space-y-4 p-2 text-xs leading-relaxed">
                      {activeTrack.plainLyrics && (
                        <div>
                          <p className="font-semibold text-[#713D16] dark:text-[#AC7D55]">원문 가사</p>
                          <p className="mt-1 whitespace-pre-line text-[#302019] dark:text-[#F8EEDD]">
                            {activeTrack.plainLyrics}
                          </p>
                        </div>
                      )}
                      {activeTrack.koreanLyrics && (
                        <div>
                          <p className="font-semibold text-[#566B50] dark:text-[#96B78B]">한국어 번역</p>
                          <p className="mt-1 whitespace-pre-line text-[#302019]/85 dark:text-[#DCC3A3]">
                            {activeTrack.koreanLyrics}
                          </p>
                        </div>
                      )}
                    </div>
                  ) : (
                    <p className="p-4 text-center text-xs text-[#713D16]/75 dark:text-[#DCC3A3]/75">
                      등록된 가사가 없습니다.
                    </p>
                  )}
                </div>
              </section>
            )}

            {/* Tracklist Column */}
            <section className={`space-y-3 ${showLyrics ? 'lg:col-span-6' : 'lg:col-span-12'}`}>
              <div className="max-h-[420px] space-y-2 overflow-y-auto pr-1">
                {filteredTracks.map((track) => {
                  const isCurrent = track.id === activeTrack.id;
                  return (
                    <button
                      key={track.id}
                      type="button"
                      onClick={() => onSelectTrack(track.id, selectedPlaylistKey)}
                      className={`flex w-full items-center justify-between gap-3 rounded-sm border p-3.5 text-left transition-colors ${
                        isCurrent
                          ? 'border-[#713D16] bg-[#F3E6D0] dark:border-[#AC7D55] dark:bg-[#2F1E16]'
                          : 'border-[#DCC3A3] bg-[#FBF5EA] hover:border-[#AC7D55] dark:border-[#4A3226] dark:bg-[#241711]'
                      }`}
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-[#713D16] dark:text-[#AC7D55]">
                          <span className="font-mono-tabular font-semibold">{track.trackNo}</span>
                          <span aria-hidden="true">·</span>
                          <span className="font-semibold">{track.project}</span>
                          <span aria-hidden="true">·</span>
                          <span>
                            {track.artist || track.character}
                            {track.latin ? ` (${track.latin})` : ''}
                          </span>
                        </div>
                        <h3 className="mt-0.5 truncate font-pixel text-base font-bold text-[#302019] dark:text-[#F8EEDD]">
                          {track.title}
                        </h3>
                      </div>

                      <span
                        className={`shrink-0 rounded-sm border px-2.5 py-1 text-[11px] font-semibold ${
                          isCurrent && isPlaying
                            ? 'border-[#566B50] bg-[#566B50] text-[#F8EEDD]'
                            : 'border-[#713D16] text-[#713D16] dark:border-[#AC7D55] dark:text-[#F8EEDD]'
                        }`}
                      >
                        {isCurrent && isPlaying ? '재생 중' : isCurrent ? '선택됨' : '재생'}
                      </span>
                    </button>
                  );
                })}
              </div>
            </section>
          </div>
        </div>
      )}
    </div>
  );
};

interface AboutUsPageProps {
  brand: SiteBrandConfig;
  faqs: FaqItem[];
  assets: Record<string, AssetSlot>;
}

export const AboutUsPage: React.FC<AboutUsPageProps> = ({brand, faqs, assets}) => {
  const [openFaqId, setOpenFaqId] = useState<string>(faqs[0]?.id ?? '');

  return (
    <div className="mx-auto max-w-6xl space-y-12 px-4 py-8 sm:px-6 lg:px-8 lg:py-10">
      {/* Studio Overview */}
      <section className="grid grid-cols-1 items-center gap-8 rounded-sm border border-[#DCC3A3] bg-[#FBF5EA] p-6 sm:p-8 md:grid-cols-12 dark:border-[#4A3226] dark:bg-[#241711]">
        <div className="flex flex-col items-center justify-center rounded-sm border border-[#DCC3A3] bg-[#F8EEDD] p-6 md:col-span-4 dark:border-[#4A3226] dark:bg-[#1B110C]">
          <SafeImage
            src={assets.mascotIdle?.src}
            alt="오너 바리스타 쥐 마스코트"
            fallbackTitle={brand.brandName}
            pixelArt
            className="h-44 w-44 rounded-sm object-contain"
          />
          <div className="mt-4 flex items-center gap-2">
            <BrandLogoEmblem src={assets.brandLogo?.src} sizeClass="h-8 w-8" />
            <div className="text-left">
              <p className="font-pixel text-sm font-bold text-[#713D16] dark:text-[#AC7D55]">
                {brand.creatorRoleLabel}
              </p>
              <p className="text-[11px] text-[#302019]/75 dark:text-[#DCC3A3]/80">
                {brand.subBrand} · {brand.establishedYear}
              </p>
            </div>
          </div>
        </div>

        <div className="md:col-span-8">
          <p className="font-pixel text-xs font-semibold tracking-wider text-[#566B50] dark:text-[#96B78B]">
            ABOUT US · {brand.subBrand}
          </p>
          <h1 className="mt-1 font-pixel text-3xl font-bold text-[#302019] dark:text-[#F8EEDD]">
            {brand.logoLineOne} {brand.logoLineTwo}
          </h1>
          <p className="mt-1 font-pixel text-base text-[#713D16] dark:text-[#AC7D55]">
            {brand.slogan}
          </p>
          <p className="mt-4 text-[15px] leading-relaxed text-[#302019]/90 dark:text-[#DCC3A3]">
            {brand.profileBio ||
              'UNMIND COFFEE는 AI 캐릭터챗과 스토리챗을 제작하는 창작 스튜디오이자, 손님들이 작품의 세계관과 분위기를 커피 한 잔처럼 음미할 수 있도록 만든 공식 카페 홈페이지입니다.'}
          </p>
          <p className="mt-3 text-sm leading-relaxed text-[#302019]/80 dark:text-[#DCC3A3]/85">
            운영과 제작은 1인 {brand.creatorRoleLabel}가 담당하며, 모든 작품은 주요 활동 플랫폼인 {brand.platformName}에서 만나보실 수 있습니다.
          </p>

          <div className="mt-6 flex flex-wrap items-center gap-3">
            {brand.showPlatformShortcut !== false &&
              brand.platformName.trim() &&
              sanitizeCatalogUrl(brand.platformUrl) && (
                <a
                  href={sanitizeCatalogUrl(brand.platformUrl)}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-2 rounded-sm bg-[#713D16] px-5 py-2.5 text-xs font-semibold text-[#F8EEDD] transition-colors hover:bg-[#5B3010] dark:bg-[#AC7D55] dark:text-[#1A100C]"
                >
                  <span>{brand.platformName} 플랫폼 이동</span>
                  <ExternalLink className="h-3.5 w-3.5" />
                </a>
              )}
            {(brand.socialLinks ?? [])
              .filter(
                (soc) =>
                  soc.visible !== false &&
                  soc.label.trim().length > 0 &&
                  Boolean(sanitizeCatalogUrl(soc.url))
              )
              .map((soc) => (
                <a
                  key={soc.id}
                  href={sanitizeCatalogUrl(soc.url)}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 rounded-sm border border-[#713D16] bg-[#F8EEDD] px-4 py-2.5 text-xs font-semibold text-[#713D16] transition-colors hover:bg-[#F3E6D0] dark:border-[#AC7D55] dark:bg-[#1B110C] dark:text-[#F5DFA4]"
                >
                  <span>{soc.label.trim()}</span>
                  <ExternalLink className="h-3.5 w-3.5" />
                </a>
              ))}
          </div>
        </div>
      </section>

      {/* FAQ Accordion */}
      <section>
        <div className="border-b border-[#DCC3A3] pb-4 dark:border-[#4A3226]">
          <p className="font-pixel text-xs font-semibold text-[#713D16] dark:text-[#AC7D55]">
            FREQUENTLY ASKED QUESTIONS
          </p>
          <h2 className="mt-1 text-2xl font-bold text-[#302019] dark:text-[#F8EEDD]">
            자주 묻는 질문
          </h2>
        </div>

        <div className="mt-6 space-y-3">
          {faqs.map((faq) => {
            const isOpen = openFaqId === faq.id;
            return (
              <div
                key={faq.id}
                className="rounded-sm border border-[#DCC3A3] bg-[#FBF5EA] dark:border-[#4A3226] dark:bg-[#241711]"
              >
                <button
                  type="button"
                  onClick={() => setOpenFaqId(isOpen ? '' : faq.id)}
                  className="flex w-full items-center justify-between gap-4 px-5 py-4 text-left"
                  aria-expanded={isOpen}
                >
                  <span className="text-sm font-bold text-[#302019] dark:text-[#F8EEDD]">
                    {faq.question}
                  </span>
                  <ChevronDown
                    className={`h-4 w-4 shrink-0 text-[#713D16] transition-transform dark:text-[#AC7D55] ${
                      isOpen ? 'rotate-180' : ''
                    }`}
                  />
                </button>
                {isOpen && (
                  <div className="border-t border-[#DCC3A3]/70 px-5 py-4 text-sm leading-relaxed text-[#302019]/85 dark:border-[#4A3226] dark:text-[#DCC3A3]">
                    {faq.answer}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
};
