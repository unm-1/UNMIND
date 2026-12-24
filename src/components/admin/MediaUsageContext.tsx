import React, {createContext, useContext} from 'react';
import type {MediaUsageMap} from '../../utils/mediaUsage';

const EMPTY_USAGE_MAP: MediaUsageMap = new Map();

const MediaUsageContext = createContext<MediaUsageMap>(EMPTY_USAGE_MAP);

export const MediaUsageProvider: React.FC<{
  usageMap: MediaUsageMap;
  children: React.ReactNode;
}> = ({usageMap, children}) => (
  <MediaUsageContext.Provider value={usageMap}>{children}</MediaUsageContext.Provider>
);

export function useMediaUsageMap(): MediaUsageMap {
  return useContext(MediaUsageContext);
}
