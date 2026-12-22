import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
} from 'firebase/firestore';
import { requireDb } from '@/lib/firebase';
import {
  DEFAULT_SITE_SETTINGS,
  type Chapter,
  type JournalTag,
  type SiteSettings,
} from '@/types/journal';
import { slugify } from '@/utils/text';

function toIso(value: unknown): string {
  if (value instanceof Timestamp) return value.toDate().toISOString();
  if (typeof value === 'string') return value;
  return '';
}

export async function listChapters(): Promise<Chapter[]> {
  const db = requireDb();
  const q = query(collection(db, 'chapters'), orderBy('order', 'asc'));
  const snap = await getDocs(q);
  return snap.docs.map((d) => {
    const data = d.data();
    return {
      id: d.id,
      name: String(data.name ?? ''),
      slug: String(data.slug ?? d.id),
      description: String(data.description ?? ''),
      order: typeof data.order === 'number' ? data.order : 0,
      createdAt: toIso(data.createdAt),
    };
  });
}

export async function createChapter(name: string, description: string, order: number): Promise<void> {
  const db = requireDb();
  await addDoc(collection(db, 'chapters'), {
    name: name.trim(),
    slug: slugify(name),
    description: description.trim(),
    order,
    createdAt: serverTimestamp(),
  });
}

export async function updateChapter(
  id: string,
  updates: { name: string; description: string; order: number }
): Promise<void> {
  const db = requireDb();
  await updateDoc(doc(db, 'chapters', id), {
    name: updates.name.trim(),
    slug: slugify(updates.name),
    description: updates.description.trim(),
    order: updates.order,
  });
}

export async function deleteChapter(id: string): Promise<void> {
  const db = requireDb();
  await deleteDoc(doc(db, 'chapters', id));
}

export async function listTags(): Promise<JournalTag[]> {
  const db = requireDb();
  const q = query(collection(db, 'tags'), orderBy('name', 'asc'));
  const snap = await getDocs(q);
  return snap.docs.map((d) => {
    const data = d.data();
    return {
      id: d.id,
      name: String(data.name ?? ''),
      slug: String(data.slug ?? d.id),
      createdAt: toIso(data.createdAt),
    };
  });
}

export async function createTag(name: string): Promise<void> {
  const db = requireDb();
  const clean = name.trim().toLowerCase();
  if (!clean) return;
  await addDoc(collection(db, 'tags'), {
    name: clean,
    slug: slugify(clean),
    createdAt: serverTimestamp(),
  });
}

export async function deleteTag(id: string): Promise<void> {
  const db = requireDb();
  await deleteDoc(doc(db, 'tags', id));
}

export async function getSiteSettings(): Promise<SiteSettings> {
  const db = requireDb();
  const snap = await getDoc(doc(db, 'settings', 'site'));
  if (!snap.exists()) return DEFAULT_SITE_SETTINGS;
  const data = snap.data();
  return {
    ...DEFAULT_SITE_SETTINGS,
    ownerName: String(data.ownerName ?? DEFAULT_SITE_SETTINGS.ownerName),
    ownerEmail: String(data.ownerEmail ?? ''),
    heroGreeting: String(data.heroGreeting ?? DEFAULT_SITE_SETTINGS.heroGreeting),
    heroNameFirst: String(data.heroNameFirst ?? DEFAULT_SITE_SETTINGS.heroNameFirst),
    heroNameSecond: String(data.heroNameSecond ?? DEFAULT_SITE_SETTINGS.heroNameSecond),
    heroDescription: String(data.heroDescription ?? DEFAULT_SITE_SETTINGS.heroDescription),
    aboutBio: String(data.aboutBio ?? DEFAULT_SITE_SETTINGS.aboutBio),
    ownerAvatar: (data.ownerAvatar as SiteSettings['ownerAvatar']) ?? null,
    landingPhoto: (data.landingPhoto as SiteSettings['landingPhoto']) ?? null,
    appearance: {
      ...DEFAULT_SITE_SETTINGS.appearance,
      ...(data.appearance as Partial<SiteSettings['appearance']> | undefined),
    },
    updatedAt: toIso(data.updatedAt),
  };
}

export async function saveSiteSettings(settings: Partial<SiteSettings>): Promise<void> {
  const db = requireDb();
  await setDoc(
    doc(db, 'settings', 'site'),
    {
      ...settings,
      updatedAt: serverTimestamp(),
    },
    { merge: true }
  );
}
