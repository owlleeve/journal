import { MOOD_OPTIONS, type JournalEntry, type MoodKey } from '@/types/journal';

export interface MoodStat {
  key: MoodKey;
  label: string;
  color: string;
  count: number;
  percentage: number;
}

export interface MonthlyActivityPoint {
  monthIndex: number; // 0-11
  label: string;
  entries: number;
  words: number;
}

export interface HourlyStat {
  hour: number;
  count: number;
}

export interface JournalInsights {
  totalEntries: number;
  publicCount: number;
  privateCount: number;
  draftCount: number;
  totalWords: number;
  averageWords: number;
  currentStreak: number;
  longestStreak: number;
  moodDistribution: MoodStat[];
  monthlyActivity: MonthlyActivityPoint[];
  hourlyActivity: HourlyStat[];
  favoriteWritingHour: number | null;
  availableYears: number[];
}

const MONTH_LABELS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

function toDayNumber(isoDate: string): number | null {
  const parts = isoDate.split('-').map(Number);
  if (parts.length !== 3 || parts.some(Number.isNaN)) return null;
  return Math.floor(Date.UTC(parts[0], parts[1] - 1, parts[2]) / 86_400_000);
}

export function computeJournalInsights(
  allEntries: JournalEntry[],
  selectedYear: number | 'all'
): JournalInsights {
  const active = allEntries.filter((e) => !e.isDeleted);

  const yearSet = new Set<number>();
  for (const entry of active) {
    const year = Number(entry.storyDate.slice(0, 4));
    if (!Number.isNaN(year) && year > 1900) yearSet.add(year);
  }
  const availableYears = Array.from(yearSet).sort((a, b) => b - a);

  const filtered =
    selectedYear === 'all'
      ? active
      : active.filter((e) => Number(e.storyDate.slice(0, 4)) === selectedYear);

  const totalEntries = filtered.length;
  const publicCount = filtered.filter((e) => e.status === 'published' && e.visibility === 'public').length;
  const privateCount = filtered.filter((e) => e.status === 'published' && e.visibility === 'private').length;
  const draftCount = filtered.filter((e) => e.status === 'draft').length;
  const totalWords = filtered.reduce((acc, e) => acc + (e.wordCount || 0), 0);
  const averageWords = totalEntries > 0 ? Math.round(totalWords / totalEntries) : 0;

  // Streaks computed strictly from storyDate (unique calendar days)
  const uniqueDays = Array.from(
    new Set(
      filtered
        .map((e) => toDayNumber(e.storyDate))
        .filter((d): d is number => d !== null)
    )
  ).sort((a, b) => a - b);

  let longestStreak = 0;
  let running = 0;
  for (let i = 0; i < uniqueDays.length; i++) {
    if (i === 0 || uniqueDays[i] === uniqueDays[i - 1] + 1) {
      running += 1;
    } else {
      running = 1;
    }
    if (running > longestStreak) longestStreak = running;
  }

  let currentStreak = 0;
  if (uniqueDays.length > 0) {
    const now = new Date();
    const todayDay = Math.floor(Date.UTC(now.getFullYear(), now.getMonth(), now.getDate()) / 86_400_000);
    const lastDay = uniqueDays[uniqueDays.length - 1];
    if (todayDay - lastDay <= 1) {
      currentStreak = 1;
      for (let i = uniqueDays.length - 2; i >= 0; i--) {
        if (uniqueDays[i + 1] - uniqueDays[i] === 1) {
          currentStreak += 1;
        } else {
          break;
        }
      }
    }
  }

  // Mood distribution
  const moodCounts = new Map<MoodKey, number>();
  let moodTotal = 0;
  for (const entry of filtered) {
    if (entry.mood) {
      moodCounts.set(entry.mood, (moodCounts.get(entry.mood) ?? 0) + 1);
      moodTotal += 1;
    }
  }
  const moodDistribution: MoodStat[] = MOOD_OPTIONS.map((opt) => {
    const count = moodCounts.get(opt.key) ?? 0;
    return {
      key: opt.key,
      label: opt.label,
      color: opt.color,
      count,
      percentage: moodTotal > 0 ? Math.round((count / moodTotal) * 100) : 0,
    };
  })
    .filter((m) => m.count > 0)
    .sort((a, b) => b.count - a.count);

  // Monthly activity based on storyDate
  const monthlyActivity: MonthlyActivityPoint[] = MONTH_LABELS.map((label, monthIndex) => ({
    monthIndex,
    label,
    entries: 0,
    words: 0,
  }));
  for (const entry of filtered) {
    const monthPart = Number(entry.storyDate.slice(5, 7));
    if (!Number.isNaN(monthPart) && monthPart >= 1 && monthPart <= 12) {
      monthlyActivity[monthPart - 1].entries += 1;
      monthlyActivity[monthPart - 1].words += entry.wordCount || 0;
    }
  }

  // Favorite writing hour
  const hourBuckets = Array.from({ length: 24 }, (_, hour) => ({ hour, count: 0 }));
  for (const entry of filtered) {
    const h = Number(entry.writingHour);
    if (!Number.isNaN(h) && h >= 0 && h <= 23) {
      hourBuckets[h].count += 1;
    }
  }
  let favoriteWritingHour: number | null = null;
  let maxHourCount = 0;
  for (const bucket of hourBuckets) {
    if (bucket.count > maxHourCount) {
      maxHourCount = bucket.count;
      favoriteWritingHour = bucket.hour;
    }
  }

  return {
    totalEntries,
    publicCount,
    privateCount,
    draftCount,
    totalWords,
    averageWords,
    currentStreak,
    longestStreak,
    moodDistribution,
    monthlyActivity,
    hourlyActivity: hourBuckets,
    favoriteWritingHour,
    availableYears,
  };
}
