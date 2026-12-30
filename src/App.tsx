import {useCallback, useEffect, useMemo, useRef, useState} from 'react';
import {Lock} from 'lucide-react';
import {BrandLogoEmblem} from './components/common/BrandLogoEmblem';
import {recordPostView} from './services/viewCountService';
import {WorkDetailModal} from './components/common/WorkDetailModal';
import {CafeGameWorld, type CafeScene} from './components/game/CafeGameWorld';
import {CafeMenuBoardModal, type MenuBoardTab} from './components/game/CafeMenuBoardModal';
import {GameOverlayModal} from './components/game/GameOverlayModal';
import {CafeHeader} from './components/layout/CafeHeader';
import {getModalTabsForPage, type ModalGroupTab} from './data/navGroups';
import {AdminConsolePage} from './components/pages/AdminConsolePage';
import {
  AboutUsPage,
  CafeRadioPage,
  LetterBoxPage,
  NoticeBoardPage,
} from './components/pages/LoungePages';
import {
  BaristaNotePage,
  ReceiptPage,
  RoastingRoomPage,
} from './components/pages/RoastingAndNotesPages';
import {ScrapbookPage} from './components/pages/ScrapbookPage';
import {StaffOnlyPage} from './components/pages/StaffOnlyPage';
import {contentService} from './services/contentService';
import {
  DEFAULT_ENVIRONMENT_CONFIG,
  DEFAULT_SCRAPBOOK_CATEGORIES,
  DEFAULT_SITE_SETTINGS,
  firestoreService,
  type PublicCafeSnapshot,
} from './services/firestoreService';
import {cafeRadioPlayer} from './services/radioPlayer';
import type {
  AdminDefaultTimePreset,
  PageId,
  RadioRepeatMode,
  RadioTrack,
  SeasonType,
  TimeOfDay,
  WorkItem,
} from './types/cafe';
import {
  getAutoSyncedEnvironment,
  timePresetToTimeOfDay,
} from './utils/cafeClock';
import {
  ALL_OST_PLAYLIST_KEY,
  buildOstPlaylistGroups,
  resolvePlaylistTracks,
} from './utils/ostPlaylists';

const VISITOR_ENV_STORAGE_KEY = 'unmind_visitor_env_v1';

interface VisitorEnvPreference {
  timeOfDay?: TimeOfDay;
  timePreset?: AdminDefaultTimePreset;
  season?: SeasonType;
}

function readVisitorEnvPreference(): VisitorEnvPreference {
  try {
    const raw = window.localStorage.getItem(VISITOR_ENV_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    const pref: VisitorEnvPreference = {};
    if (parsed.timeOfDay === 'morning' || parsed.timeOfDay === 'evening') {
      pref.timeOfDay = parsed.timeOfDay;
    }
    if (
      parsed.timePreset === 'dawn' ||
      parsed.timePreset === 'day' ||
      parsed.timePreset === 'dusk' ||
      parsed.timePreset === 'night'
    ) {
      pref.timePreset = parsed.timePreset;
    }
    if (
      parsed.season === 'spring' ||
      parsed.season === 'summer' ||
      parsed.season === 'autumn' ||
      parsed.season === 'winter'
    ) {
      pref.season = parsed.season;
    }
    return pref;
  } catch {
    return {};
  }
}

function writeVisitorEnvPreference(next: VisitorEnvPreference): void {
  try {
    window.localStorage.setItem(VISITOR_ENV_STORAGE_KEY, JSON.stringify(next));
  } catch {
    // ignore storage quota / privacy mode errors
  }
}

function isAdminPath(pathname: string): boolean {
  return pathname === '/admin' || pathname.startsWith('/admin/');
}

export default function App() {
  const initialLocalSnapshot = useMemo(() => contentService.getSnapshot(), []);
  const initialVisitorPref = useMemo(() => readVisitorEnvPreference(), []);
  const initialAutoEnv = useMemo(() => getAutoSyncedEnvironment(), []);

  const [isAdminRoute, setIsAdminRoute] = useState<boolean>(() =>
    typeof window !== 'undefined' ? isAdminPath(window.location.pathname) : false
  );

  // Instant synchronous initial state from local catalog, seamlessly hydrated by Firestore
  const [publicData, setPublicData] = useState<PublicCafeSnapshot>(() => ({
    fromFirestore: false,
    brand: initialLocalSnapshot.brand,
    environment: DEFAULT_ENVIRONMENT_CONFIG,
    siteSettings: DEFAULT_SITE_SETTINGS,
    assets: initialLocalSnapshot.assets,
    cafeDecor: [],
    works: initialLocalSnapshot.works,
    roasting: initialLocalSnapshot.roasting,
    notes: initialLocalSnapshot.notes,
    receipts: initialLocalSnapshot.receipts,
    notices: initialLocalSnapshot.notices,
    radioTracks: [],
    scrapbookCategories: DEFAULT_SCRAPBOOK_CATEGORIES,
    scrapbookPosts: [],
    cachedAtMs: 0,
  }));

  // Game & Modal State
  const [scene, setScene] = useState<CafeScene>('exterior');
  const [modalPage, setModalPage] = useState<PageId | null>(null);
  const [menuTab, setMenuTab] = useState<MenuBoardTab>('all');
  const [selectedWork, setSelectedWork] = useState<WorkItem | null>(null);
  const [isLetterDirty, setIsLetterDirty] = useState<boolean>(false);
  const [pendingNavAction, setPendingNavAction] = useState<(() => void) | null>(null);

  // Visitor Environment State (auto-synced to current date & time unless visitor overrides locally)
  const initialResolvedPreset: AdminDefaultTimePreset =
    initialVisitorPref.timePreset ??
    (initialVisitorPref.timeOfDay
      ? initialVisitorPref.timeOfDay === 'evening'
        ? 'night'
        : 'day'
      : initialAutoEnv.timePreset);
  const [timeOfDay, setTimeOfDay] = useState<TimeOfDay>(
    initialVisitorPref.timeOfDay ?? timePresetToTimeOfDay(initialResolvedPreset)
  );
  const [timePreset, setTimePreset] = useState<AdminDefaultTimePreset>(
    initialResolvedPreset
  );
  const [season, setSeason] = useState<SeasonType>(
    initialVisitorPref.season ?? initialAutoEnv.season
  );

  // Café Radio state (zero preload / zero autoplay)
  const [radioTracks, setRadioTracks] = useState<RadioTrack[]>([]);
  const [activeTrackId, setActiveTrackId] = useState<string>('');
  const [activePlaylistKey, setActivePlaylistKey] = useState<string>(ALL_OST_PLAYLIST_KEY);
  const [isRadioPlaying, setIsRadioPlaying] = useState<boolean>(false);
  const [repeatMode, setRepeatMode] = useState<RadioRepeatMode>('all');
  const [audioCurrentTime, setAudioCurrentTime] = useState<number>(0);
  const [audioDuration, setAudioDuration] = useState<number>(0);
  const [radioVolume, setRadioVolume] = useState<number>(0.65);

  const ostPlaylistGroups = useMemo(
    () => buildOstPlaylistGroups(radioTracks, publicData.works, publicData.assets),
    [radioTracks, publicData.works, publicData.assets]
  );

  const activePlaylistTracks = useMemo(
    () => resolvePlaylistTracks(ostPlaylistGroups, radioTracks, activePlaylistKey),
    [ostPlaylistGroups, radioTracks, activePlaylistKey]
  );

  const tracksRef = useRef<RadioTrack[]>(radioTracks);
  const activePlaylistTracksRef = useRef<RadioTrack[]>(activePlaylistTracks);
  const activeTrackIdRef = useRef<string>(activeTrackId);
  const repeatModeRef = useRef<RadioRepeatMode>(repeatMode);

  useEffect(() => {
    tracksRef.current = radioTracks;
  }, [radioTracks]);

  useEffect(() => {
    activePlaylistTracksRef.current = activePlaylistTracks;
  }, [activePlaylistTracks]);

  useEffect(() => {
    activeTrackIdRef.current = activeTrackId;
  }, [activeTrackId]);

  useEffect(() => {
    repeatModeRef.current = repeatMode;
  }, [repeatMode]);

  useEffect(() => {
    if (selectedWork?.id) {
      recordPostView('work', selectedWork.id);
    }
  }, [selectedWork?.id]);

  // Listen to browser Back/Forward history navigation for /admin <-> /
  useEffect(() => {
    const onPopState = () => {
      setIsAdminRoute(isAdminPath(window.location.pathname));
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  const navigateToAdmin = useCallback(() => {
    setModalPage(null);
    if (!isAdminPath(window.location.pathname)) {
      window.history.pushState({}, '', '/admin');
    }
    setIsAdminRoute(true);
  }, []);

  const navigateToHome = useCallback(() => {
    if (isAdminPath(window.location.pathname)) {
      window.history.pushState({}, '', '/');
    }
    setIsAdminRoute(false);
  }, []);

  // Load Firestore public catalog + fallback OST tracks
  const syncPublicData = useCallback(async (forceRefresh = false) => {
    const [remote, localOst] = await Promise.all([
      firestoreService.loadPublicCafeData(forceRefresh),
      contentService.loadOstTracks(),
    ]);

    setPublicData(remote);

    const activeTracks = remote.fromFirestore
      ? remote.radioTracks
      : remote.radioTracks.length > 0
        ? remote.radioTracks
        : localOst;
    setRadioTracks(activeTracks);
    if (activeTracks.length > 0) {
      setActiveTrackId((prev) =>
        prev && activeTracks.some((t) => t.id === prev) ? prev : activeTracks[0].id
      );
    } else {
      setActiveTrackId('');
      cafeRadioPlayer.stop();
      setIsRadioPlaying(false);
    }

    // Keep live clock/season sync unless visitor has set manual overrides in localStorage
    const visitorPref = readVisitorEnvPreference();
    const liveEnv = getAutoSyncedEnvironment();
    if (!visitorPref.timePreset && !visitorPref.timeOfDay) {
      setTimeOfDay(liveEnv.timeOfDay);
      setTimePreset(liveEnv.timePreset);
    }
    if (!visitorPref.season) {
      setSeason(liveEnv.season);
    }
  }, []);

  useEffect(() => {
    void syncPublicData(false);
  }, [syncPublicData]);

  // Periodically sync un-overridden time preset & season with current local clock/date
  useEffect(() => {
    const syncLiveClock = () => {
      const visitorPref = readVisitorEnvPreference();
      const liveEnv = getAutoSyncedEnvironment();
      if (!visitorPref.timePreset && !visitorPref.timeOfDay) {
        setTimePreset((prev) => (prev === liveEnv.timePreset ? prev : liveEnv.timePreset));
        setTimeOfDay((prev) => (prev === liveEnv.timeOfDay ? prev : liveEnv.timeOfDay));
      }
      if (!visitorPref.season) {
        setSeason((prev) => (prev === liveEnv.season ? prev : liveEnv.season));
      }
    };

    const intervalId = window.setInterval(syncLiveClock, 60_000);
    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        syncLiveClock();
      }
    };
    document.addEventListener('visibilitychange', handleVisibilityChange);
    return () => {
      window.clearInterval(intervalId);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    };
  }, []);

  // Sync dark mode class
  useEffect(() => {
    const root = document.documentElement;
    if (timeOfDay === 'evening') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
  }, [timeOfDay]);

  // Sync favicon dynamically if admin sets faviconUrl
  useEffect(() => {
    const favUrl = publicData.brand.faviconUrl?.trim();
    if (!favUrl) return;
    let link = document.querySelector<HTMLLinkElement>('link[rel="icon"]');
    if (!link) {
      link = document.createElement('link');
      link.rel = 'icon';
      document.head.appendChild(link);
    }
    link.href = favUrl;
  }, [publicData.brand.faviconUrl]);

  // Radio player event hooks
  useEffect(() => {
    cafeRadioPlayer.setCallbacks({
      onTimeUpdate: (curr, dur) => {
        setAudioCurrentTime(curr);
        if (dur > 0) {
          setAudioDuration(dur);
        }
      },
      onEnded: () => {
        const queue =
          activePlaylistTracksRef.current.length > 0
            ? activePlaylistTracksRef.current
            : tracksRef.current;
        if (queue.length === 0) {
          setIsRadioPlaying(false);
          return;
        }
        const currentIdx = Math.max(
          0,
          queue.findIndex((t) => t.id === activeTrackIdRef.current)
        );
        if (repeatModeRef.current === 'one') {
          const sameTrack = queue[currentIdx];
          if (sameTrack) {
            setAudioCurrentTime(0);
            void cafeRadioPlayer.playTrack(sameTrack, true).then((ok) => {
              setIsRadioPlaying(ok);
            });
          }
          return;
        }
        const nextTrack = queue[(currentIdx + 1) % queue.length];
        if (nextTrack) {
          setActiveTrackId(nextTrack.id);
          setAudioCurrentTime(0);
          setAudioDuration(0);
          void cafeRadioPlayer.playTrack(nextTrack, true).then((ok) => {
            setIsRadioPlaying(ok);
          });
        }
      },
      onError: () => {
        setIsRadioPlaying(false);
      },
    });

    return () => {
      cafeRadioPlayer.stop();
    };
  }, []);

  const handleVisitorChangeTimeOfDay = (nextTime: TimeOfDay) => {
    const nextPreset: AdminDefaultTimePreset = nextTime === 'evening' ? 'night' : 'day';
    setTimeOfDay(nextTime);
    setTimePreset(nextPreset);
    const current = readVisitorEnvPreference();
    writeVisitorEnvPreference({...current, timeOfDay: nextTime, timePreset: nextPreset});
  };

  const handleVisitorChangeTimePreset = (nextPreset: AdminDefaultTimePreset) => {
    const nextTime: TimeOfDay = timePresetToTimeOfDay(nextPreset);
    setTimePreset(nextPreset);
    setTimeOfDay(nextTime);
    const current = readVisitorEnvPreference();
    writeVisitorEnvPreference({...current, timeOfDay: nextTime, timePreset: nextPreset});
  };

  const handleVisitorChangeSeason = (nextSeason: SeasonType) => {
    setSeason(nextSeason);
    const current = readVisitorEnvPreference();
    writeVisitorEnvPreference({...current, season: nextSeason});
  };

  const directory = useMemo(
    () => publicData.siteSettings.navMenuItems ?? initialLocalSnapshot.directory,
    [publicData.siteSettings.navMenuItems, initialLocalSnapshot.directory]
  );

  const visiblePageIds = useMemo(() => {
    const set = new Set<PageId>();
    directory.forEach((item) => {
      if (item.visible !== false) {
        if (item.id === 'scrapbook' && publicData.siteSettings.scrapbookEnabled === false) {
          return;
        }
        set.add(item.id);
      }
    });
    return set;
  }, [directory, publicData.siteSettings.scrapbookEnabled]);

  const effectiveDirectory = useMemo(
    () =>
      directory.map((item) =>
        item.id === 'scrapbook' && publicData.siteSettings.scrapbookEnabled === false
          ? {...item, visible: false}
          : item
      ),
    [directory, publicData.siteSettings.scrapbookEnabled]
  );

  const anyMenuTabVisible =
    visiblePageIds.has('menu') ||
    visiblePageIds.has('signature') ||
    visiblePageIds.has('seasonal') ||
    visiblePageIds.has('roasting');

  const handleOpenModal = (page: PageId, requestedMenuTab?: MenuBoardTab) => {
    if (page === 'home') {
      setModalPage(null);
      return;
    }
    if (page === 'menu') {
      if (!anyMenuTabVisible) return;
      const fallbackTab: MenuBoardTab = visiblePageIds.has('menu')
        ? 'all'
        : visiblePageIds.has('signature')
          ? 'signature'
          : visiblePageIds.has('seasonal')
            ? 'seasonal'
            : 'upcoming';
      const resolvedTab =
        requestedMenuTab === 'signature' && !visiblePageIds.has('signature')
          ? fallbackTab
          : requestedMenuTab === 'seasonal' && !visiblePageIds.has('seasonal')
            ? fallbackTab
            : requestedMenuTab === 'all' && !visiblePageIds.has('menu')
              ? fallbackTab
              : requestedMenuTab === 'upcoming' && !visiblePageIds.has('roasting')
                ? fallbackTab
                : requestedMenuTab ?? fallbackTab;
      setMenuTab(resolvedTab);
      setModalPage('menu');
      return;
    }
    if (!visiblePageIds.has(page)) {
      return;
    }
    if (page === 'signature') {
      setMenuTab('signature');
    } else if (page === 'seasonal') {
      setMenuTab('seasonal');
    }
    setModalPage(page);
  };

  const requestPageTransition = useCallback(
    (nextPage: PageId, action: () => void) => {
      if (modalPage === 'letter' && isLetterDirty && nextPage !== 'letter') {
        setPendingNavAction(() => action);
        return;
      }
      action();
    },
    [modalPage, isLetterDirty]
  );

  const handleSelectModalTab = (tab: ModalGroupTab) => {
    requestPageTransition(tab.targetPage, () => {
      handleOpenModal(tab.targetPage);
    });
  };

  const handleToggleRadio = () => {
    if (!publicData.siteSettings.radioEnabled) return;
    const track = radioTracks.find((t) => t.id === activeTrackId) || radioTracks[0];
    if (!track) return;
    if (isRadioPlaying) {
      cafeRadioPlayer.pause();
      setIsRadioPlaying(false);
    } else {
      if (!activeTrackId) {
        setActiveTrackId(track.id);
      }
      cafeRadioPlayer.setVolume(radioVolume);
      void cafeRadioPlayer.playTrack(track).then((ok) => {
        setIsRadioPlaying(ok);
        if (ok) recordPostView('radio', track.id);
      });
    }
  };

  const handleSelectTrack = (trackId: string, playlistKey?: string) => {
    const track = radioTracks.find((t) => t.id === trackId);
    if (!track) return;
    if (playlistKey !== undefined) {
      setActivePlaylistKey(playlistKey);
      activePlaylistTracksRef.current = resolvePlaylistTracks(
        ostPlaylistGroups,
        radioTracks,
        playlistKey
      );
    }
    setActiveTrackId(trackId);
    activeTrackIdRef.current = trackId;
    setAudioCurrentTime(0);
    setAudioDuration(0);
    cafeRadioPlayer.setVolume(radioVolume);
    void cafeRadioPlayer.playTrack(track, true).then((ok) => {
      setIsRadioPlaying(ok);
      if (ok) recordPostView('radio', track.id);
    });
  };

  const handlePlayPlaylist = (playlistKey: string) => {
    const queue = resolvePlaylistTracks(ostPlaylistGroups, radioTracks, playlistKey);
    if (queue.length === 0) return;
    setActivePlaylistKey(playlistKey);
    activePlaylistTracksRef.current = queue;
    setRepeatMode('all');
    repeatModeRef.current = 'all';
    handleSelectTrack(queue[0].id, playlistKey);
  };

  const handlePrevTrack = () => {
    const queue = activePlaylistTracks.length > 0 ? activePlaylistTracks : radioTracks;
    if (queue.length === 0) return;
    const idx = Math.max(
      0,
      queue.findIndex((t) => t.id === activeTrackId)
    );
    const prevIdx = (idx - 1 + queue.length) % queue.length;
    handleSelectTrack(queue[prevIdx].id);
  };

  const handleNextTrack = () => {
    const queue = activePlaylistTracks.length > 0 ? activePlaylistTracks : radioTracks;
    if (queue.length === 0) return;
    const idx = Math.max(
      0,
      queue.findIndex((t) => t.id === activeTrackId)
    );
    const nextIdx = (idx + 1) % queue.length;
    handleSelectTrack(queue[nextIdx].id);
  };

  const handleToggleRepeatMode = () => {
    setRepeatMode((prev) => (prev === 'all' ? 'one' : 'all'));
  };

  const handleSeek = (seconds: number, autoPlay = false) => {
    const track = radioTracks.find((t) => t.id === activeTrackId) || radioTracks[0];
    if (!track) return;
    if (!activeTrackId) {
      setActiveTrackId(track.id);
      activeTrackIdRef.current = track.id;
    }
    cafeRadioPlayer.setVolume(radioVolume);
    void cafeRadioPlayer.seek(seconds, track, autoPlay).then((playing) => {
      if (autoPlay) {
        setIsRadioPlaying(playing);
      }
    });
  };

  const handleChangeVolume = (val: number) => {
    setRadioVolume(val);
    cafeRadioPlayer.setVolume(val);
  };

  /* ------------------------------------------------------------------------ */
  /* ROUTE 1: /admin ADMIN CONSOLE                                            */
  /* ------------------------------------------------------------------------ */
  if (isAdminRoute) {
    return (
      <AdminConsolePage
        onBackToHome={navigateToHome}
        onPublicDataUpdated={() => syncPublicData(true)}
      />
    );
  }

  /* ------------------------------------------------------------------------ */
  /* ROUTE 2: PUBLIC MAINTENANCE SCREEN (when admin enables maintenanceMode)  */
  /* ------------------------------------------------------------------------ */
  if (publicData.siteSettings.maintenanceMode) {
    return (
      <div className="flex min-h-[100dvh] flex-col items-center justify-center bg-[#F8EEDD] px-4 py-10 text-center text-[#302019] dark:bg-[#1A100C] dark:text-[#F8EEDD]">
        <div className="w-full max-w-lg rounded-sm border-2 border-[#713D16] bg-[#FBF5EA] p-8 shadow-xl dark:border-[#AC7D55] dark:bg-[#241711]">
          <div className="mx-auto flex justify-center">
            <BrandLogoEmblem src={publicData.assets.brandLogo?.src} sizeClass="h-14 w-14" />
          </div>
          <p className="mt-4 font-pixel text-xs font-bold tracking-widest text-[#713D16] dark:text-[#AC7D55]">
            {publicData.brand.brandName} · MAINTENANCE
          </p>
          <h1 className="mt-1 text-2xl font-bold">카페 점검 중입니다</h1>
          <p className="mt-3 text-sm leading-relaxed text-[#302019]/85 dark:text-[#DCC3A3]">
            {publicData.siteSettings.maintenanceMessage ||
              '잠시 카페 원두와 메뉴를 정비하고 있습니다. 곧 다시 문을 열겠습니다.'}
          </p>
          <div className="mt-6 border-t border-[#DCC3A3] pt-4 dark:border-[#4A3226]">
            <button
              type="button"
              onClick={navigateToAdmin}
              className="inline-flex items-center gap-1.5 rounded-sm border border-[#713D16] px-4 py-2 text-xs font-semibold text-[#713D16] hover:bg-[#713D16] hover:text-[#F8EEDD] dark:border-[#AC7D55] dark:text-[#F5DFA4]"
            >
              <Lock className="h-3.5 w-3.5" />
              <span>STAFF ONLY (/admin)</span>
            </button>
          </div>
        </div>
      </div>
    );
  }

  /* ------------------------------------------------------------------------ */
  /* ROUTE 3: PUBLIC UNMIND COFFEE CAFÉ                                       */
  /* ------------------------------------------------------------------------ */
  const activeTrack = radioTracks.find((t) => t.id === activeTrackId) || radioTracks[0];
  const modalMeta = modalPage ? directory.find((d) => d.id === modalPage) : undefined;
  const activeSelectedWork = selectedWork
    ? publicData.works.find((w) => w.id === selectedWork.id) ?? selectedWork
    : null;

  return (
    <div className="flex min-h-[100dvh] flex-col bg-[#F8EEDD] text-[#302019] transition-colors duration-200 lg:h-[100dvh] lg:overflow-hidden dark:bg-[#1A100C] dark:text-[#F8EEDD]">
      <CafeHeader
        brand={publicData.brand}
        logoAsset={publicData.assets.brandLogo}
        activeModalPage={modalPage}
        directory={effectiveDirectory}
        onSelectPage={(page) =>
          requestPageTransition(page, () => handleOpenModal(page))
        }
        onOpenAdmin={navigateToAdmin}
      />

      {/* Single-Screen Layered Pixel Game World */}
      <CafeGameWorld
        scene={scene}
        brand={publicData.brand}
        timeOfDay={timeOfDay}
        timePreset={timePreset}
        season={season}
        assets={publicData.assets}
        guests={publicData.siteSettings.cafeGuests ?? []}
        cafeDecor={publicData.cafeDecor ?? []}
        navMenuItems={effectiveDirectory}
        spatialLayout={publicData.siteSettings.spatialLayout}
        activeEventTag={publicData.siteSettings.activeEventTag}
        guestDragEnabled={publicData.siteSettings.guestDragEnabled !== false}
        baristaDialogues={publicData.siteSettings.baristaDialogues}
        exteriorGuideText={publicData.siteSettings.exteriorGuideText}
        interiorGuideText={publicData.siteSettings.interiorGuideText}
        activeTrack={activeTrack}
        radioTracks={radioTracks}
        works={publicData.works}
        isRadioPlaying={isRadioPlaying}
        weatherEffectsEnabled={publicData.environment.weatherEffectsEnabled}
        animationsEnabled={publicData.environment.animationsEnabled}
        hasOpenModal={modalPage !== null || activeSelectedWork !== null}
        onEnterCafe={() => setScene('interior')}
        onExitCafe={() => {
          setModalPage(null);
          setScene('exterior');
        }}
        onOpenModal={handleOpenModal}
        onChangeTimeOfDay={handleVisitorChangeTimeOfDay}
        onChangeTimePreset={handleVisitorChangeTimePreset}
        onChangeSeason={handleVisitorChangeSeason}
        onToggleRadio={handleToggleRadio}
        onSelectTrack={(trackId) => handleSelectTrack(trackId)}
        onSelectWork={setSelectedWork}
      />

      {/* In-Game Framed Modal Overlays */}
      <GameOverlayModal
        isOpen={modalPage !== null}
        enTitle={modalMeta?.enLabel ?? 'CAFÉ'}
        koTitle={modalMeta?.koLabel ?? ''}
        tabs={getModalTabsForPage(modalPage, effectiveDirectory)}
        onSelectTab={handleSelectModalTab}
        onClose={() => {
          if (pendingNavAction) {
            setPendingNavAction(null);
            return;
          }
          requestPageTransition('home', () => setModalPage(null));
        }}
      >
        {(modalPage === 'menu' || modalPage === 'signature' || modalPage === 'seasonal') && (
          <CafeMenuBoardModal
            key={`${modalPage}-${menuTab}`}
            brand={publicData.brand}
            initialTab={menuTab}
            works={publicData.works}
            seriesCatalog={publicData.siteSettings.seriesCatalog}
            menuSortMode={publicData.siteSettings.menuSortMode}
            roasting={publicData.roasting}
            assets={publicData.assets}
            visiblePageIds={visiblePageIds}
            onSelectWork={setSelectedWork}
            onOpenRoastingRoom={() => handleOpenModal('roasting')}
          />
        )}

        {modalPage === 'roasting' && (
          <RoastingRoomPage
            roasting={publicData.roasting}
            assets={publicData.assets}
            works={publicData.works}
            seriesCatalog={publicData.siteSettings.seriesCatalog}
            menuSortMode={publicData.siteSettings.menuSortMode}
            pairingMenuCatalog={publicData.siteSettings.pairingMenuCatalog ?? []}
            onSelectWork={setSelectedWork}
          />
        )}

        {modalPage === 'note' && <BaristaNotePage notes={publicData.notes} />}

        {modalPage === 'receipt' && (
          <ReceiptPage receipts={publicData.receipts} works={publicData.works} />
        )}

        {modalPage === 'notice' && (
          <NoticeBoardPage
            notices={publicData.notices}
            boardEnabled={publicData.siteSettings.boardEnabled}
            visitorPostingEnabled={publicData.siteSettings.visitorPostingEnabled}
            onOpenLetterBox={
              visiblePageIds.has('letter') ? () => handleOpenModal('letter') : undefined
            }
          />
        )}

        {modalPage === 'letter' && (
          <LetterBoxPage
            brand={publicData.brand}
            lettersEnabled={publicData.siteSettings.lettersEnabled}
            forbiddenNoticeOverride={publicData.siteSettings.letterForbiddenNotice}
            onDirtyChange={setIsLetterDirty}
          />
        )}

        {modalPage === 'scrapbook' && (
          <ScrapbookPage
            posts={publicData.scrapbookPosts}
            categories={publicData.scrapbookCategories}
            scrapbookEnabled={publicData.siteSettings.scrapbookEnabled !== false}
          />
        )}

        {modalPage === 'radio' && (
          <CafeRadioPage
            tracks={radioTracks}
            works={publicData.works}
            assets={publicData.assets}
            activeTrackId={activeTrackId}
            activePlaylistKey={activePlaylistKey}
            isPlaying={isRadioPlaying}
            repeatMode={repeatMode}
            currentTime={audioCurrentTime}
            duration={audioDuration}
            volume={radioVolume}
            turntableSrc={publicData.assets.objTurntable?.src}
            radioEnabled={publicData.siteSettings.radioEnabled}
            onTogglePlay={handleToggleRadio}
            onSelectTrack={handleSelectTrack}
            onPlayPlaylist={handlePlayPlaylist}
            onPrevTrack={handlePrevTrack}
            onNextTrack={handleNextTrack}
            onToggleRepeatMode={handleToggleRepeatMode}
            onSeek={handleSeek}
            onChangeVolume={handleChangeVolume}
          />
        )}

        {modalPage === 'about' && (
          <AboutUsPage
            brand={publicData.brand}
            faqs={publicData.siteSettings.faqs}
            assets={publicData.assets}
          />
        )}

        {modalPage === 'staff' && (
          <StaffOnlyPage
            brand={publicData.brand}
            worksCount={publicData.works.length}
            noticesCount={publicData.notices.length}
            radioCount={radioTracks.length}
            onEnterAdminPage={navigateToAdmin}
          />
        )}
      </GameOverlayModal>

      {/* Work Tasting Detail Modal */}
      <WorkDetailModal
        work={activeSelectedWork}
        assets={publicData.assets}
        pairingMenuCatalog={publicData.siteSettings.pairingMenuCatalog ?? []}
        onClose={() => setSelectedWork(null)}
        onNavigateReceipt={
          visiblePageIds.has('receipt') ? () => handleOpenModal('receipt') : undefined
        }
      />

      {/* Anonymous Letter Draft-Loss Confirmation Modal */}
      {pendingNavAction && (
        <div
          className="fixed inset-0 z-[70] flex items-center justify-center bg-[#140B08]/75 p-4"
          role="alertdialog"
          aria-modal="true"
          aria-labelledby="letter-leave-title"
          aria-describedby="letter-leave-desc"
          onClick={() => setPendingNavAction(null)}
        >
          <div
            className="w-full max-w-sm rounded-sm border-2 border-[#713D16] bg-[#F8EEDD] p-5 text-[#302019] shadow-2xl dark:border-[#AC7D55] dark:bg-[#1E130E] dark:text-[#F8EEDD]"
            onClick={(e) => e.stopPropagation()}
          >
            <h3 id="letter-leave-title" className="font-pixel text-sm font-bold text-[#713D16] dark:text-[#F5DFA4]">
              작성 중인 편지가 있습니다
            </h3>
            <p id="letter-leave-desc" className="mt-2 text-xs leading-relaxed text-[#302019]/85 dark:text-[#DCC3A3]">
              지금 나가면 작성하던 편지 내용과 첨부 파일이 사라집니다. 나갈까요?
            </p>
            <div className="mt-4 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setPendingNavAction(null)}
                className="min-h-[44px] rounded-sm border border-[#DCC3A3] bg-[#FBF5EA] px-3.5 text-xs font-semibold text-[#302019] transition-colors hover:border-[#713D16] dark:border-[#4A3226] dark:bg-[#241711] dark:text-[#F8EEDD]"
              >
                계속 작성하기
              </button>
              <button
                type="button"
                onClick={() => {
                  const action = pendingNavAction;
                  setPendingNavAction(null);
                  setIsLetterDirty(false);
                  action();
                }}
                className="min-h-[44px] rounded-sm bg-[#713D16] px-3.5 text-xs font-semibold text-[#F8EEDD] transition-colors hover:bg-[#5A2F10] dark:bg-[#AC7D55] dark:text-[#1A100C]"
              >
                나가기
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
