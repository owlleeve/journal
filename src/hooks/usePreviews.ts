import { queryOptions } from '@tanstack/react-query';
import { isFirebaseConfigured } from '@/lib/firebase';
import { listEntryPreviews } from '@/services/entries';

// The cover and guest archive share one read of published previews.
// Never mix this cache with the owner's full entries.
export const previewOptions = queryOptions({
  queryKey: ['archive', 'published-previews'],
  queryFn: () => isFirebaseConfigured ? listEntryPreviews() : Promise.resolve([]),
  staleTime: 60_000,
});
