import JSZip from 'jszip';
import type { Chapter, JournalEntry, JournalTag, SiteSettings } from '@/types/journal';

function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  URL.revokeObjectURL(url);
}

function escapeYaml(value: string): string {
  return `"${value.replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"`;
}

export function exportJournalAsJson(payload: {
  entries: JournalEntry[];
  chapters: Chapter[];
  tags: JournalTag[];
  settings: SiteSettings;
}) {
  const bundle = {
    exportedAt: new Date().toISOString(),
    app: 'owlleeve',
    version: 1,
    settings: payload.settings,
    chapters: payload.chapters,
    tags: payload.tags,
    entries: payload.entries,
  };

  const blob = new Blob([JSON.stringify(bundle, null, 2)], {
    type: 'application/json;charset=utf-8',
  });
  const stamp = new Date().toISOString().slice(0, 10);
  downloadBlob(blob, `owlleeve-backup-${stamp}.json`);
}

export async function exportEntriesAsMarkdownZip(entries: JournalEntry[]) {
  const zip = new JSZip();
  const folder = zip.folder('entries');
  if (!folder) return;

  for (const entry of entries) {
    const frontmatterLines = [
      '---',
      `id: ${escapeYaml(entry.id)}`,
      `title: ${escapeYaml(entry.title)}`,
      `slug: ${escapeYaml(entry.slug)}`,
      `storyDate: ${escapeYaml(entry.storyDate)}`,
      `status: ${escapeYaml(entry.status)}`,
      `visibility: ${escapeYaml(entry.visibility)}`,
      entry.chapterName ? `chapter: ${escapeYaml(entry.chapterName)}` : null,
      entry.mood ? `mood: ${escapeYaml(entry.mood)}` : null,
      entry.tags.length > 0 ? `tags: [${entry.tags.map(escapeYaml).join(', ')}]` : 'tags: []',
      entry.coverImage?.secureUrl ? `coverImage: ${escapeYaml(entry.coverImage.secureUrl)}` : null,
      entry.excerpt ? `excerpt: ${escapeYaml(entry.excerpt)}` : null,
      `wordCount: ${entry.wordCount}`,
      `isDeleted: ${entry.isDeleted}`,
      '---',
      '',
    ].filter((line): line is string => line !== null);

    const markdown = `${frontmatterLines.join('\n')}${entry.content}\n`;
    const safeSlug = (entry.slug || entry.id).replace(/[^a-z0-9-_]/gi, '-');
    const filename = `${entry.storyDate || 'undated'}-${safeSlug}.md`;
    folder.file(filename, markdown);
  }

  const blob = await zip.generateAsync({ type: 'blob' });
  const stamp = new Date().toISOString().slice(0, 10);
  downloadBlob(blob, `owlleeve-markdown-${stamp}.zip`);
}
