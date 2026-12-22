import React, {useEffect} from 'react';
import {X} from 'lucide-react';

interface GameOverlayModalProps {
  isOpen: boolean;
  enTitle: string;
  koTitle: string;
  onClose: () => void;
  children: React.ReactNode;
}

export const GameOverlayModal: React.FC<GameOverlayModalProps> = ({
  isOpen,
  enTitle,
  koTitle,
  onClose,
  children,
}) => {
  useEffect(() => {
    if (!isOpen) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-[55] flex items-end justify-center bg-[#140B08]/75 p-0 sm:items-center sm:p-4 md:p-6"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label={`${enTitle} ${koTitle}`}
    >
      <div
        className="flex max-h-[92dvh] w-full flex-col overflow-hidden rounded-t-sm border-2 border-[#713D16] bg-[#F8EEDD] text-[#302019] shadow-2xl sm:max-h-[90dvh] sm:max-w-[min(96vw,80rem)] sm:rounded-sm dark:border-[#AC7D55] dark:bg-[#1E130E] dark:text-[#F8EEDD]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Modal Wooden Title Bar */}
        <div className="flex shrink-0 items-center justify-between gap-4 border-b border-[#DCC3A3] bg-[#302019] px-4 py-3 text-[#F8EEDD] sm:px-6 dark:border-[#4A3226] dark:bg-[#140C09]">
          <div className="flex min-w-0 items-baseline gap-2.5">
            <span className="truncate font-pixel text-base font-bold tracking-wider text-[#F8EEDD] sm:text-lg">
              {enTitle}
            </span>
            <span className="truncate text-xs text-[#DCC3A3]">{koTitle}</span>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="inline-flex h-10 items-center gap-1.5 rounded-sm border border-[#5E4132] bg-[#241711] px-3 text-xs font-semibold text-[#F8EEDD] transition-colors hover:border-[#AC7D55] hover:bg-[#3A251B] focus-visible:outline-2 focus-visible:outline-[#AC7D55]"
            aria-label="창 닫기"
          >
            <X className="h-4 w-4" />
            <span className="hidden sm:inline">카페로 돌아가기</span>
          </button>
        </div>

        {/* Scrollable Content Body */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-6">{children}</div>
      </div>
    </div>
  );
};
