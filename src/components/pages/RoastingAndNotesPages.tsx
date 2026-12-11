import React, {useMemo, useState} from 'react';
import type {
  AssetSlot,
  BaristaNote,
  ReceiptEntry,
  RoastingProject,
  WorkItem,
} from '../../types/cafe';
import {sortReceiptsByWorkUpdate} from '../../utils/workCatalog';
import {BrandLogoEmblem} from '../common/BrandLogoEmblem';
import {SafeImage} from '../common/SafeImage';
import {
  PixelCoffeeBeans,
  PixelReceiptIcon,
  PixelSteamingCup,
} from '../pixel/PixelSprites';

interface RoastingPageProps {
  roasting: RoastingProject[];
  assets: Record<string, AssetSlot>;
}

export const RoastingRoomPage: React.FC<RoastingPageProps> = ({roasting, assets}) => {
  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8 lg:py-10">
      {/* Header + 16:9 Pixel Roasting Room Banner */}
      <div className="grid grid-cols-1 items-stretch gap-8 lg:grid-cols-12">
        <div className="flex flex-col justify-between rounded-sm border border-[#DCC3A3] bg-[#FBF5EA] p-6 sm:p-8 lg:col-span-5 dark:border-[#4A3226] dark:bg-[#241711]">
          <div>
            <div className="flex items-center gap-3">
              <PixelCoffeeBeans className="h-10 w-10 shrink-0" />
              <p className="font-pixel text-xs font-semibold tracking-wider text-[#713D16] dark:text-[#AC7D55]">
                ROASTING ROOM · UPCOMING
              </p>
            </div>
            <h1 className="mt-3 text-2xl font-bold text-[#302019] sm:text-3xl dark:text-[#F8EEDD]">
              제작 중인 작품 및 출시 예고
            </h1>
            <p className="mt-3 text-sm leading-relaxed text-[#302019]/85 dark:text-[#DCC3A3]">
              생두 선별부터 1차 크랙, 테이스팅 점검까지. 현재 UNMIND COFFEE 로스팅 실에서 볶아지고 있는 차기작의 공개 예정 일정을 확인하실 수 있습니다.
            </p>
          </div>
          <div className="mt-6 border-t border-[#DCC3A3] pt-4 text-xs text-[#566B50] dark:border-[#4A3226] dark:text-[#96B78B]">
            비공개 프롬프트·내부 설정 원본은 공개되지 않으며, 출시 방향성과 테이스팅 메모만 안내됩니다.
          </div>
        </div>

        <div className="overflow-hidden rounded-sm border border-[#DCC3A3] bg-[#302019] lg:col-span-7 dark:border-[#4A3226]">
          <SafeImage
            src={assets.roastingBanner?.src}
            alt="로스팅 룸 픽셀 아트 작업실"
            fallbackTitle="ROASTING ROOM"
            pixelArt
            className="aspect-[16/9] h-full w-full object-cover"
          />
        </div>
      </div>

      {/* Roasting Queue Cards */}
      <div className="mt-10 grid grid-cols-1 gap-6 md:grid-cols-3">
        {roasting.map((item) => (
          <article
            key={item.id}
            className="flex flex-col justify-between rounded-sm border border-[#DCC3A3] bg-[#FBF5EA] p-6 dark:border-[#4A3226] dark:bg-[#241711]"
          >
            <div>
              <div className="flex items-center justify-between gap-2 text-xs text-[#713D16] dark:text-[#AC7D55]">
                <span className="font-mono-tabular font-semibold">{item.code}</span>
                <span>{item.stage}</span>
              </div>
              <h2 className="mt-2 text-lg font-bold text-[#302019] dark:text-[#F8EEDD]">
                {item.workingTitle}
              </h2>
              <p className="mt-1 text-xs font-medium text-[#566B50] dark:text-[#96B78B]">
                {item.genre} · {item.beanOrigin}
              </p>
              <p className="mt-4 text-sm leading-relaxed text-[#302019]/85 dark:text-[#DCC3A3]">
                {item.previewNote}
              </p>
            </div>

            <div className="mt-6 border-t border-[#DCC3A3] pt-4 dark:border-[#4A3226]">
              <div className="flex items-center justify-between text-xs">
                <span className="text-[#302019]/75 dark:text-[#DCC3A3]/75">로스팅 진척도</span>
                <span className="font-mono-tabular font-bold text-[#713D16] dark:text-[#F8EEDD]">
                  {item.progress}%
                </span>
              </div>
              <div className="mt-2 h-2.5 w-full overflow-hidden rounded-xs bg-[#DCC3A3]/60 dark:bg-[#3B261C]">
                <div
                  className="h-full bg-[#713D16] dark:bg-[#AC7D55]"
                  style={{width: `${item.progress}%`}}
                />
              </div>
              <p className="mt-2.5 font-mono-tabular text-xs text-[#713D16] dark:text-[#AC7D55]">
                목표 오픈: {item.targetRelease}
              </p>
            </div>
          </article>
        ))}
      </div>
    </div>
  );
};

interface BaristaNotePageProps {
  notes: BaristaNote[];
}

export const BaristaNotePage: React.FC<BaristaNotePageProps> = ({notes}) => {
  const [selectedCategory, setSelectedCategory] = useState<string>('전체');
  const [activeNoteId, setActiveNoteId] = useState<string>(notes[0]?.id ?? '');

  const filteredNotes = notes.filter((n) =>
    selectedCategory === '전체' ? true : n.category === selectedCategory
  );
  const activeNote =
    filteredNotes.find((n) => n.id === activeNoteId) || filteredNotes[0] || notes[0];

  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8 lg:py-10">
      <div className="flex flex-col justify-between gap-4 border-b border-[#DCC3A3] pb-6 md:flex-row md:items-end dark:border-[#4A3226]">
        <div className="flex items-start gap-4">
          <PixelSteamingCup className="h-11 w-11 shrink-0" />
          <div>
            <p className="font-pixel text-xs font-semibold tracking-wider text-[#713D16] dark:text-[#AC7D55]">
              BARISTA&apos;S NOTE · DEVLOG
            </p>
            <h1 className="mt-1 text-2xl font-bold text-[#302019] sm:text-3xl dark:text-[#F8EEDD]">
              제작 일지 및 비하인드
            </h1>
            <p className="mt-2 text-sm text-[#302019]/80 dark:text-[#DCC3A3]">
              작품의 분위기 설계와 대사 톤, 카페 운영 기록을 담은 바리스타의 작업 수첩입니다.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1 rounded-sm border border-[#DCC3A3] bg-[#F3E6D0] p-1 dark:border-[#4A3226] dark:bg-[#241711]">
          {['전체', '제작 일지', '캐릭터 비하인드', '카페 운영기'].map((cat) => (
            <button
              key={cat}
              type="button"
              onClick={() => setSelectedCategory(cat)}
              className={`rounded-xs px-3 py-1.5 text-xs font-medium whitespace-nowrap transition-colors ${
                selectedCategory === cat
                  ? 'bg-[#713D16] text-[#F8EEDD]'
                  : 'text-[#302019]/80 hover:text-[#302019] dark:text-[#DCC3A3]'
              }`}
            >
              {cat}
            </button>
          ))}
        </div>
      </div>

      <div className="mt-8 grid grid-cols-1 gap-8 lg:grid-cols-12">
        {/* Left List */}
        <div className="space-y-3 lg:col-span-5">
          {filteredNotes.map((note) => {
            const isSelected = activeNote?.id === note.id;
            return (
              <button
                key={note.id}
                type="button"
                onClick={() => setActiveNoteId(note.id)}
                className={`w-full rounded-sm border p-4 text-left transition-colors ${
                  isSelected
                    ? 'border-[#713D16] bg-[#F3E6D0] dark:border-[#AC7D55] dark:bg-[#2F1E16]'
                    : 'border-[#DCC3A3] bg-[#FBF5EA] hover:border-[#AC7D55] dark:border-[#4A3226] dark:bg-[#241711]'
                }`}
              >
                <div className="flex items-center gap-2 text-xs text-[#713D16] dark:text-[#AC7D55]">
                  <span className="font-mono-tabular font-semibold">{note.number}</span>
                  <span aria-hidden="true">·</span>
                  <span>{note.category}</span>
                  <span aria-hidden="true">·</span>
                  <span>{note.publishedAt}</span>
                </div>
                <h2 className="mt-1.5 text-base font-bold text-[#302019] dark:text-[#F8EEDD]">
                  {note.title}
                </h2>
                <p className="mt-1 line-clamp-2 text-xs text-[#302019]/80 dark:text-[#DCC3A3]/80">
                  {note.excerpt}
                </p>
              </button>
            );
          })}
        </div>

        {/* Right Reader Pane */}
        {activeNote && (
          <article className="rounded-sm border border-[#DCC3A3] bg-[#FBF5EA] p-6 sm:p-8 lg:col-span-7 dark:border-[#4A3226] dark:bg-[#241711]">
            <div className="flex flex-wrap items-center gap-2 border-b border-[#DCC3A3] pb-4 text-xs text-[#713D16] dark:border-[#4A3226] dark:text-[#AC7D55]">
              <span className="font-mono-tabular font-semibold">{activeNote.number}</span>
              <span aria-hidden="true">·</span>
              <span>{activeNote.category}</span>
              <span aria-hidden="true">·</span>
              <span>{activeNote.publishedAt}</span>
              <span aria-hidden="true">·</span>
              <span>{activeNote.readTime}</span>
              {activeNote.relatedWork && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="font-semibold text-[#566B50] dark:text-[#96B78B]">
                    연관 작품: {activeNote.relatedWork}
                  </span>
                </>
              )}
            </div>
            <h2 className="mt-5 text-2xl font-bold leading-snug text-[#302019] dark:text-[#F8EEDD]">
              {activeNote.title}
            </h2>
            <div className="mt-6 space-y-4 text-[15px] leading-relaxed text-[#302019]/90 dark:text-[#F8EEDD]/90">
              {activeNote.paragraphs.map((p, idx) => (
                <p key={idx}>{p}</p>
              ))}
            </div>
          </article>
        )}
      </div>
    </div>
  );
};

interface ReceiptPageProps {
  receipts: ReceiptEntry[];
  works?: WorkItem[];
}

export const ReceiptPage: React.FC<ReceiptPageProps> = ({receipts, works = []}) => {
  const [selectedWork, setSelectedWork] = useState<string>('ALL');
  const sortedReceipts = useMemo(
    () => sortReceiptsByWorkUpdate(receipts, works),
    [receipts, works]
  );
  const workTitles = Array.from(new Set(sortedReceipts.map((r) => r.workTitle)));
  const visibleReceipts = sortedReceipts.filter((r) =>
    selectedWork === 'ALL' ? true : r.workTitle === selectedWork
  );

  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8 lg:py-10">
      <div className="flex flex-col justify-between gap-4 border-b border-[#DCC3A3] pb-6 md:flex-row md:items-end dark:border-[#4A3226]">
        <div className="flex items-start gap-4">
          <PixelReceiptIcon className="h-11 w-11 shrink-0" />
          <div>
            <p className="font-pixel text-xs font-semibold tracking-wider text-[#713D16] dark:text-[#AC7D55]">
              RECEIPT · UPDATE CHANGELOG
            </p>
            <h1 className="mt-1 text-2xl font-bold text-[#302019] sm:text-3xl dark:text-[#F8EEDD]">
              작품별 업데이트 영수증
            </h1>
            <p className="mt-2 text-sm text-[#302019]/80 dark:text-[#DCC3A3]">
              대사 다듬기, 신규 분기 추가, 오탈자 교정 등 작품별 업데이트 내역을 영수증 형식으로 발행합니다.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1 rounded-sm border border-[#DCC3A3] bg-[#F3E6D0] p-1 dark:border-[#4A3226] dark:bg-[#241711]">
          <button
            type="button"
            onClick={() => setSelectedWork('ALL')}
            className={`rounded-xs px-3 py-1.5 text-xs font-medium whitespace-nowrap ${
              selectedWork === 'ALL'
                ? 'bg-[#302019] text-[#F8EEDD] dark:bg-[#AC7D55] dark:text-[#1A100C]'
                : 'text-[#302019]/80 dark:text-[#DCC3A3]'
            }`}
          >
            전체 영수증
          </button>
          {workTitles.map((title) => (
            <button
              key={title}
              type="button"
              onClick={() => setSelectedWork(title)}
              className={`rounded-xs px-3 py-1.5 text-xs font-medium whitespace-nowrap ${
                selectedWork === title
                  ? 'bg-[#302019] text-[#F8EEDD] dark:bg-[#AC7D55] dark:text-[#1A100C]'
                  : 'text-[#302019]/80 dark:text-[#DCC3A3]'
              }`}
            >
              {title}
            </button>
          ))}
        </div>
      </div>

      {/* Serrated Thermal Paper Receipts */}
      <div className="mt-8 grid grid-cols-1 gap-6 md:grid-cols-2">
        {visibleReceipts.map((rcpt) => (
          <article
            key={rcpt.id}
            className="receipt-serrated-bottom border border-[#DCC3A3] bg-[#FBF5EA] px-6 pb-9 pt-6 text-[#302019] dark:border-[#4A3226] dark:bg-[#241711] dark:text-[#F8EEDD]"
          >
            <div className="border-b border-dashed border-[#AC7D55] pb-4 text-center">
              <div className="mb-2 flex justify-center">
                <BrandLogoEmblem sizeClass="h-9 w-9" />
              </div>
              <p className="font-pixel text-sm font-bold tracking-widest text-[#713D16] dark:text-[#AC7D55]">
                UNMIND COFFEE · STORY ROASTERS
              </p>
              <h2 className="mt-1 font-pixel text-xl font-bold">{rcpt.workTitle}</h2>
              <div className="mt-2 flex items-center justify-center gap-3 font-mono-tabular text-xs text-[#302019]/75 dark:text-[#DCC3A3]">
                <span>{rcpt.receiptNo}</span>
                <span>·</span>
                <span>{rcpt.version}</span>
                <span>·</span>
                <span>{rcpt.updatedAt}</span>
              </div>
            </div>

            <div className="mt-4 space-y-3 border-b border-dashed border-[#AC7D55] pb-4">
              {rcpt.items.map((item) => (
                <div key={item.itemCode} className="text-xs">
                  <div className="flex items-baseline justify-between gap-2 font-semibold">
                    <span>{item.description}</span>
                    <span className="shrink-0 font-mono-tabular text-[#713D16] dark:text-[#AC7D55]">
                      {item.itemCode}
                    </span>
                  </div>
                  <p className="mt-0.5 text-[#302019]/75 dark:text-[#DCC3A3]/80">
                    {item.detail}
                  </p>
                </div>
              ))}
            </div>

            <div className="mt-4 flex items-center justify-between font-mono-tabular text-[11px] text-[#713D16] dark:text-[#DCC3A3]">
              <span>ISSUED BY: {rcpt.barista}</span>
              <span>ITEMS: {rcpt.items.length}</span>
            </div>
            <p className="mt-3 text-center font-pixel text-xs tracking-wider text-[#566B50] dark:text-[#96B78B]">
              {rcpt.footerNote}
            </p>
          </article>
        ))}
      </div>
    </div>
  );
};
