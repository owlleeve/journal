import { useQuery } from '@tanstack/react-query';
import { isFirebaseConfigured } from '@/lib/firebase';
import { getSiteSettings, listChapters, listTags } from '@/services/taxonomy';
import { DEFAULT_SITE_SETTINGS } from '@/types/journal';

export function useSiteSettings() {
  return useQuery({
    queryKey: ['site-settings'],
    queryFn: async () => {
      if (!isFirebaseConfigured) return DEFAULT_SITE_SETTINGS;
      return getSiteSettings();
    },
    staleTime: 5 * 60 * 1000,
  });
}

export function useChapters() {
  return useQuery({
    queryKey: ['chapters'],
    queryFn: async () => {
      if (!isFirebaseConfigured) return [];
      return listChapters();
    },
    staleTime: 5 * 60 * 1000,
  });
}

export function useTags() {
  return useQuery({
    queryKey: ['tags'],
    queryFn: async () => {
      if (!isFirebaseConfigured) return [];
      return listTags();
    },
    staleTime: 5 * 60 * 1000,
  });
}
