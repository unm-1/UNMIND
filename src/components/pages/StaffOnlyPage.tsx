import React from 'react';
import {ArrowRight, Lock, ShieldCheck} from 'lucide-react';
import type {SiteBrandConfig} from '../../types/cafe';
import {PixelStaffDoor} from '../pixel/PixelSprites';

interface StaffOnlyPageProps {
  brand: SiteBrandConfig;
  worksCount: number;
  noticesCount: number;
  radioCount: number;
  onEnterAdminPage: () => void;
}

export const StaffOnlyPage: React.FC<StaffOnlyPageProps> = ({
  brand,
  worksCount,
  noticesCount,
  radioCount,
  onEnterAdminPage,
}) => {
  return (
    <div className="mx-auto max-w-3xl px-4 py-10 sm:px-6 lg:px-8">
      <div className="rounded-sm border border-[#DCC3A3] bg-[#FBF5EA] p-6 text-center sm:p-8 dark:border-[#4A3226] dark:bg-[#241711]">
        <div className="mx-auto flex h-20 w-20 items-center justify-center rounded-sm border border-[#DCC3A3] bg-[#F8EEDD] dark:border-[#4A3226] dark:bg-[#1B110C]">
          <PixelStaffDoor className="h-14 w-14" />
        </div>

        <p className="mt-5 font-pixel text-xs font-semibold tracking-widest text-[#713D16] dark:text-[#AC7D55]">
          STAFF ONLY / /admin
        </p>
        <h1 className="mt-1 text-2xl font-bold text-[#302019] dark:text-[#F8EEDD]">
          {brand.brandName} 관리자 전용 백오피스
        </h1>
        <p className="mx-auto mt-3 max-w-lg text-sm leading-relaxed text-[#302019]/85 dark:text-[#DCC3A3]">
          작품 카탈로그, 로스팅 룸, 바리스타 노트, 공지사항, 익명 쪽지함, CAFÉ RADIO 음원·가사,
          이미지 URL 및 카페 분위기를 실시간으로 관리할 수 있는 운영 공간입니다.
        </p>

        {/* Live Public Catalog Summary */}
        <div className="mx-auto mt-6 grid max-w-md grid-cols-3 gap-2.5 text-xs">
          <div className="rounded-sm border border-[#DCC3A3] bg-[#F8EEDD] p-3 dark:border-[#4A3226] dark:bg-[#1B110C]">
            <p className="text-[11px] text-[#713D16] dark:text-[#AC7D55]">공개 작품</p>
            <p className="mt-1 font-mono-tabular text-lg font-bold">{worksCount}</p>
          </div>
          <div className="rounded-sm border border-[#DCC3A3] bg-[#F8EEDD] p-3 dark:border-[#4A3226] dark:bg-[#1B110C]">
            <p className="text-[11px] text-[#713D16] dark:text-[#AC7D55]">공지</p>
            <p className="mt-1 font-mono-tabular text-lg font-bold">{noticesCount}</p>
          </div>
          <div className="rounded-sm border border-[#DCC3A3] bg-[#F8EEDD] p-3 dark:border-[#4A3226] dark:bg-[#1B110C]">
            <p className="text-[11px] text-[#713D16] dark:text-[#AC7D55]">라디오 곡</p>
            <p className="mt-1 font-mono-tabular text-lg font-bold">{radioCount}</p>
          </div>
        </div>

        {/* UID & Security Rules Disclosure */}
        <div className="mx-auto mt-6 max-w-xl rounded-sm border border-[#AC7D55] bg-[#F3E6D0] p-4 text-left text-xs leading-relaxed text-[#302019] dark:border-[#6A4835] dark:bg-[#1B110C] dark:text-[#DCC3A3]">
          <div className="flex items-start gap-2.5">
            <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-[#566B50] dark:text-[#96B78B]" />
            <div>
              <p className="font-bold text-[#713D16] dark:text-[#F5DFA4]">
                Google 계정 + 지정 관리자 UID 권한 검증
              </p>
              <p className="mt-1">
                일반 Google 계정으로 로그인하더라도 Firestore{' '}
                <code className="font-mono-tabular">admins/&#123;UID&#125;</code>에 등록된
                관리자만 접근할 수 있으며, 일반 손님은 로그인 없이 카페를 이용하실 수 있습니다.
              </p>
            </div>
          </div>
        </div>

        <div className="mt-7 flex justify-center">
          <button
            type="button"
            onClick={onEnterAdminPage}
            className="inline-flex items-center gap-2 rounded-sm bg-[#713D16] px-6 py-3 text-sm font-semibold text-[#F8EEDD] transition-colors hover:bg-[#5B3010] dark:bg-[#AC7D55] dark:text-[#1A100C]"
          >
            <Lock className="h-4 w-4" />
            <span>관리자 페이지 (/admin) 들어가기</span>
            <ArrowRight className="h-4 w-4" />
          </button>
        </div>
      </div>
    </div>
  );
};
