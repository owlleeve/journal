export type EntryStatus = 'draft' | 'published';
export type EntryVisibility = 'public' | 'private';

export type MoodKey =
  | 'happy'
  | 'calm'
  | 'reflective'
  | 'grateful'
  | 'inspired'
  | 'tired'
  | 'melancholic'
  | 'confused';

export type MediaScope =
  | 'site-landing'
  | 'site-avatar'
  | 'entry-cover'
  | 'entry-inline-public'
  | 'entry-cover-private'
  | 'entry-inline-private';

export type MediaDeliveryType = 'upload' | 'authenticated';

export interface MediaAsset {
  provider: 'cloudinary';
  publicId: string;
  secureUrl: string;
  resourceType: 'image';
  deliveryType?: MediaDeliveryType;
  scope: MediaScope;
  alt?: string;
  focalX?: number;
  focalY?: number;
  zoom?: number;
}

export interface PreviewMediaAsset {
  provider: 'cloudinary';
  secureUrl: string;
  resourceType: 'image';
  scope: 'entry-cover';
  alt?: string;
  focalX?: number;
  focalY?: number;
  zoom?: number;
}

export interface EntryAttachment {
  provider: 'cloudinary';
  publicId: string;
  secureUrl: string;
  resourceType: 'image';
  deliveryType?: MediaDeliveryType;
  scope: 'entry-inline-public' | 'entry-inline-private';
  name: string;
}

export interface JournalEntry {
  id: string;
  title: string;
  slug: string;
  excerpt: string;
  content: string;
  coverImage: MediaAsset | null;
  attachments: EntryAttachment[];
  chapterId: string | null;
  chapterName: string | null;
  tags: string[];
  mood: MoodKey | null;
  storyDate: string; // YYYY-MM-DD
  writingHour: number; // 0 - 23
  wordCount: number;
  readingTimeMinutes: number;
  status: EntryStatus;
  visibility: EntryVisibility;
  isDeleted: boolean;
  deletedAt: string | null;
  createdAt: string;
  updatedAt: string;
  publishedAt: string | null;
}

export interface EntryPreview {
  entryId: string;
  title: string;
  slug: string;
  excerpt: string | null; // null for private entries
  coverImage: PreviewMediaAsset | null;
  chapterId: string | null;
  chapterName: string | null;
  tags: string[];
  mood: MoodKey | null;
  storyDate: string; // YYYY-MM-DD
  storyYear: number;
  visibility: EntryVisibility;
  status: 'published';
  readingTimeMinutes: number;
  updatedAt: string;
}

export interface Chapter {
  id: string;
  name: string;
  slug: string;
  description: string;
  order: number;
  createdAt: string;
}

export interface JournalTag {
  id: string;
  name: string;
  slug: string;
  createdAt: string;
}

export interface AppearanceSettings {
  readingWidth: 'narrow' | 'comfortable' | 'wide';
  serifScale: 'normal' | 'large';
  showMoodInArchive: boolean;
}

export interface SiteSettings {
  ownerName: string;
  ownerEmail: string;
  heroGreeting: string;
  heroNameFirst: string;
  heroNameSecond: string;
  heroDescription: string;
  aboutBio: string;
  ownerAvatar: MediaAsset | null;
  landingPhoto: MediaAsset | null;
  appearance: AppearanceSettings;
  updatedAt: string;
}

export interface EntryDraftInput {
  id?: string;
  title: string;
  slug?: string;
  excerpt: string;
  content: string;
  coverImage: MediaAsset | null;
  attachments: EntryAttachment[];
  chapterId: string | null;
  chapterName: string | null;
  tags: string[];
  mood: MoodKey | null;
  storyDate: string;
  writingHour?: number;
  status: EntryStatus;
  visibility: EntryVisibility;
}

export const MOOD_OPTIONS: ReadonlyArray<{
  key: MoodKey;
  label: string;
  color: string;
}> = [
  { key: 'happy', label: 'Happy', color: '#4E7BFF' },
  { key: 'calm', label: 'Calm', color: '#7D9BFF' },
  { key: 'reflective', label: 'Reflective', color: '#A7B8FF' },
  { key: 'grateful', label: 'Grateful', color: '#65D1B8' },
  { key: 'inspired', label: 'Inspired', color: '#9D8BFF' },
  { key: 'tired', label: 'Tired', color: '#7888B5' },
  { key: 'melancholic', label: 'Melancholic', color: '#586999' },
  { key: 'confused', label: 'Confused', color: '#B49CFF' },
];

export const DEFAULT_SITE_SETTINGS: SiteSettings = {
  ownerName: 'Olivia Oktaviani',
  ownerEmail: '',
  heroGreeting: "hi, i'm",
  heroNameFirst: 'olivia',
  heroNameSecond: 'oktaviani',
  heroDescription: 'Little joys, late nights, and everything in between.',
  aboutBio:
    'Writing to remember the small days — quiet evenings, campus skies, and unfinished thoughts.',
  ownerAvatar: null,
  landingPhoto: null,
  appearance: {
    readingWidth: 'comfortable',
    serifScale: 'normal',
    showMoodInArchive: true,
  },
  updatedAt: '',
};
