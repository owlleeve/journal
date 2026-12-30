import { useEffect, useState, type ChangeEvent, type FormEvent } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  BookOpen,
  Download,
  FileArchive,
  ImagePlus,
  KeyRound,
  Loader2,
  Palette,
  Plus,
  RotateCcw,
  Tag,
  Trash2,
  User,
} from 'lucide-react';
import { EmailLoginSettings } from '@/components/EmailLoginSettings';
import { useSearchParams } from 'react-router-dom';
import { Layout } from '@/components/Layout';
import { useAuth } from '@/context/AuthContext';
import { useChapters, useSiteSettings, useTags } from '@/hooks/useSiteSettings';
import { isFirebaseConfigured } from '@/lib/firebase';
import {
  listAllEntriesForExport,
  listTrashedEntries,
  permanentlyDeleteEntry,
  restoreEntryFromTrash,
} from '@/services/entries';
import { deleteMediaAsset, uploadSiteAsset, validateImageFile } from '@/services/media';
import {
  createChapter,
  createTag,
  deleteChapter,
  deleteTag,
  saveSiteSettings,
} from '@/services/taxonomy';
import { DEFAULT_SITE_SETTINGS, type JournalEntry, type SiteSettings } from '@/types/journal';
import { exportEntriesAsMarkdownZip, exportJournalAsJson } from '@/utils/export';
import { formatStoryDate } from '@/utils/text';

type SettingsTab = 'profile' | 'email' | 'chapters' | 'tags' | 'trash' | 'appearance' | 'export';

export function SettingsPage() {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const { data: settings = DEFAULT_SITE_SETTINGS } = useSiteSettings();
  const { data: chapters = [] } = useChapters();
  const { data: tags = [] } = useTags();

  const { data: trashedEntries = [], isLoading: trashLoading } = useQuery<JournalEntry[]>({
    queryKey: ['trashed-entries'],
    enabled: isFirebaseConfigured,
    queryFn: listTrashedEntries,
  });

  const [params, setParams] = useSearchParams();
  const selected = params.get('tab');
  const tab = ['email', 'chapters', 'tags', 'trash', 'appearance', 'export'].includes(selected ?? '')
    ? selected : 'profile';
  const setTab = (value: SettingsTab) =>
    setParams(value === 'profile' ? {} : { tab: value }, { replace: true });
  const [form, setForm] = useState<SiteSettings>(settings);
  const [saving, setSaving] = useState(false);
  const [uploadingLanding, setUploadingLanding] = useState(false);
  const [pendingLandingFile, setPendingLandingFile] = useState<File | null>(null);
  const [pendingLandingPreview, setPendingLandingPreview] = useState<string | null>(null);
  const [uploadingAvatar, setUploadingAvatar] = useState(false);
  const [exporting, setExporting] = useState<'json' | 'zip' | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  useEffect(() => {
    return () => {
      if (pendingLandingPreview) URL.revokeObjectURL(pendingLandingPreview);
    };
  }, [pendingLandingPreview]);

  const [newChapterName, setNewChapterName] = useState('');
  const [newChapterDesc, setNewChapterDesc] = useState('');
  const [newTagName, setNewTagName] = useState('');

  useEffect(() => {
    setForm(settings);
  }, [settings]);

  const showToast = (msg: string) => {
    setFeedback(msg);
    window.setTimeout(() => setFeedback(null), 3500);
  };

  const handleSaveProfile = async (e: FormEvent) => {
    e.preventDefault();
    if (!isFirebaseConfigured) return;
    setSaving(true);
    try {
      await saveSiteSettings({
        ownerName: form.ownerName,
        ownerEmail: '',
        heroGreeting: form.heroGreeting,
        heroNameFirst: form.heroNameFirst,
        heroNameSecond: form.heroNameSecond,
        heroDescription: form.heroDescription,
        aboutBio: form.aboutBio,
        appearance: form.appearance,
      });
      await queryClient.invalidateQueries({ queryKey: ['site-settings'] });
      showToast('Settings saved.');
    } finally {
      setSaving(false);
    }
  };

  const handleLandingSelect = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const validationError = validateImageFile(file);
    if (validationError) {
      showToast(validationError);
      return;
    }
    if (pendingLandingPreview) URL.revokeObjectURL(pendingLandingPreview);
    setPendingLandingFile(file);
    setPendingLandingPreview(URL.createObjectURL(file));
  };

  const handleCancelLandingPreview = () => {
    if (pendingLandingPreview) URL.revokeObjectURL(pendingLandingPreview);
    setPendingLandingFile(null);
    setPendingLandingPreview(null);
  };

  const handleConfirmLandingUpload = async () => {
    if (!pendingLandingFile || !isFirebaseConfigured) return;
    setUploadingLanding(true);
    let newlyUploaded: SiteSettings['landingPhoto'] = null;
    try {
      const oldPublicId = form.landingPhoto?.publicId;
      newlyUploaded = await uploadSiteAsset('landing', pendingLandingFile);
      try {
        await saveSiteSettings({ landingPhoto: newlyUploaded });
      } catch (saveErr) {
        // Roll back newly uploaded orphan so existing landing photo stays intact
        await deleteMediaAsset(newlyUploaded.publicId).catch(() => {});
        throw saveErr;
      }
      setForm((prev) => ({ ...prev, landingPhoto: newlyUploaded }));
      handleCancelLandingPreview();
      if (oldPublicId && oldPublicId !== newlyUploaded.publicId) {
        void deleteMediaAsset(oldPublicId).catch(() => {});
      }
      await queryClient.invalidateQueries({ queryKey: ['site-settings'] });
      showToast('Landing photo updated on Cloudinary.');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Landing photo upload failed.');
    } finally {
      setUploadingLanding(false);
    }
  };

  const handleRemoveLandingPhoto = async () => {
    const oldPublicId = form.landingPhoto?.publicId;
    try {
      await saveSiteSettings({ landingPhoto: null });
      setForm((prev) => ({ ...prev, landingPhoto: null }));
      if (oldPublicId) void deleteMediaAsset(oldPublicId).catch(() => {});
      await queryClient.invalidateQueries({ queryKey: ['site-settings'] });
      showToast('Landing photo removed.');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to remove landing photo.');
    }
  };

  const handleAvatarUpload = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !isFirebaseConfigured) return;
    const validationError = validateImageFile(file);
    if (validationError) {
      showToast(validationError);
      return;
    }
    setUploadingAvatar(true);
    try {
      const oldPublicId = form.ownerAvatar?.publicId;
      const uploaded = await uploadSiteAsset('avatar', file);
      try {
        await saveSiteSettings({ ownerAvatar: uploaded });
      } catch (saveErr) {
        await deleteMediaAsset(uploaded.publicId).catch(() => {});
        throw saveErr;
      }
      setForm((prev) => ({ ...prev, ownerAvatar: uploaded }));
      if (oldPublicId && oldPublicId !== uploaded.publicId) {
        void deleteMediaAsset(oldPublicId).catch(() => {});
      }
      await queryClient.invalidateQueries({ queryKey: ['site-settings'] });
      showToast('Profile photo updated.');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Profile photo upload failed.');
    } finally {
      setUploadingAvatar(false);
    }
  };

  const handleAddChapter = async (e: FormEvent) => {
    e.preventDefault();
    if (!newChapterName.trim()) return;
    await createChapter(newChapterName, newChapterDesc, chapters.length + 1);
    setNewChapterName('');
    setNewChapterDesc('');
    await queryClient.invalidateQueries({ queryKey: ['chapters'] });
    showToast('Chapter added.');
  };

  const handleDeleteChapter = async (id: string, name: string) => {
    if (!window.confirm(`Delete chapter "${name}"? Existing entries keep their content.`)) return;
    await deleteChapter(id);
    await queryClient.invalidateQueries({ queryKey: ['chapters'] });
    showToast('Chapter deleted.');
  };

  const handleAddTag = async (e: FormEvent) => {
    e.preventDefault();
    if (!newTagName.trim()) return;
    await createTag(newTagName);
    setNewTagName('');
    await queryClient.invalidateQueries({ queryKey: ['tags'] });
    showToast('Tag added.');
  };

  const handleDeleteTag = async (id: string) => {
    await deleteTag(id);
    await queryClient.invalidateQueries({ queryKey: ['tags'] });
  };

  const handleRestore = async (entry: JournalEntry) => {
    await restoreEntryFromTrash(entry);
    await queryClient.invalidateQueries({ queryKey: ['trashed-entries'] });
    await queryClient.invalidateQueries({ queryKey: ['archive'] });
    await queryClient.invalidateQueries({ queryKey: ['owner-entries'] });
    showToast(`Restored "${entry.title}".`);
  };

  const handlePermanentDelete = async (entry: JournalEntry) => {
    const confirmed = window.confirm(
      `Permanently delete "${entry.title}"? This will also remove its cover photo and Cloudinary attachments and cannot be undone.`
    );
    if (!confirmed) return;
    await permanentlyDeleteEntry(entry);
    await queryClient.invalidateQueries({ queryKey: ['trashed-entries'] });
    await queryClient.invalidateQueries({ queryKey: ['archive'] });
    await queryClient.invalidateQueries({ queryKey: ['owner-entries'] });
    showToast('Entry and Cloudinary assets permanently deleted.');
  };

  const handleExportJson = async () => {
    setExporting('json');
    try {
      const allEntries = isFirebaseConfigured ? await listAllEntriesForExport() : [];
      exportJournalAsJson({
        entries: allEntries,
        chapters,
        tags,
        settings: form,
      });
      showToast('JSON backup exported.');
    } finally {
      setExporting(null);
    }
  };

  const handleExportZip = async () => {
    setExporting('zip');
    try {
      const allEntries = isFirebaseConfigured ? await listAllEntriesForExport() : [];
      await exportEntriesAsMarkdownZip(allEntries);
      showToast('Markdown ZIP exported.');
    } finally {
      setExporting(null);
    }
  };

  return (
    <Layout tone="navy">
      <div className="archive-atmosphere">
        <div className="archive-atmosphere__grain" aria-hidden="true" />

        <main className="page-content archive-stage">
          <div className="settings-header">
            <div>
              <h1 className="serif-title archive-display">Settings</h1>
              <p className="archive-lead-note">
                Manage your profile, About photo, chapters, tags, Trash, and backups.
              </p>
            </div>
            {feedback && <div className="settings-toast">{feedback}</div>}
          </div>

          <div className="settings-shell">
          <nav className="settings-nav" aria-label="Settings sections">
            <button
              type="button"
              className={`settings-nav__item${tab === 'profile' ? ' settings-nav__item--active' : ''}`}
              onClick={() => setTab('profile')}
            >
              <User size={16} /> Profile &amp; About
            </button>
            <button
              type="button"
              className={`settings-nav__item${tab === 'email' ? ' settings-nav__item--active' : ''}`}
              onClick={() => setTab('email')}
            >
              <KeyRound size={16} /> Email login
            </button>
            <button
              type="button"
              className={`settings-nav__item${tab === 'chapters' ? ' settings-nav__item--active' : ''}`}
              onClick={() => setTab('chapters')}
            >
              <BookOpen size={16} /> Chapters
            </button>
            <button
              type="button"
              className={`settings-nav__item${tab === 'tags' ? ' settings-nav__item--active' : ''}`}
              onClick={() => setTab('tags')}
            >
              <Tag size={16} /> Tags
            </button>
            <button
              type="button"
              className={`settings-nav__item${tab === 'trash' ? ' settings-nav__item--active' : ''}`}
              onClick={() => setTab('trash')}
            >
              <Trash2 size={16} /> Trash
              {trashedEntries.length > 0 && (
                <span className="settings-nav__count">{trashedEntries.length}</span>
              )}
            </button>
            <button
              type="button"
              className={`settings-nav__item${tab === 'appearance' ? ' settings-nav__item--active' : ''}`}
              onClick={() => setTab('appearance')}
            >
              <Palette size={16} /> Appearance
            </button>
            <button
              type="button"
              className={`settings-nav__item${tab === 'export' ? ' settings-nav__item--active' : ''}`}
              onClick={() => setTab('export')}
            >
              <Download size={16} /> Export Data
            </button>
          </nav>

          <section className="settings-body">
            {tab === 'email' && <EmailLoginSettings />}
            {tab === 'profile' && (
              <form onSubmit={(e) => void handleSaveProfile(e)} className="settings-stack">
                <div className="settings-profile-row">
                  <img
                    src={form.ownerAvatar?.secureUrl || '/eyes.svg'}
                    alt={form.ownerName}
                    className="settings-avatar"
                  />
                  <div>
                    <strong style={{ display: 'block', fontSize: '1.05rem', color: 'var(--color-ice)' }}>
                      {form.ownerName}
                    </strong>
                    <span style={{ fontSize: '0.86rem', color: 'var(--ink-on-dark-subtle)' }}>
                      {user?.email || 'Verified Owner'}
                    </span>
                  </div>
                  <label className="btn btn--light btn--sm" style={{ marginLeft: 'auto' }}>
                    {uploadingAvatar ? <Loader2 size={14} className="spin" /> : 'Change Photo'}
                    <input
                      type="file"
                      accept="image/*"
                      hidden
                      onChange={(e) => void handleAvatarUpload(e)}
                      disabled={uploadingAvatar || !isFirebaseConfigured}
                    />
                  </label>
                </div>

                <div className="settings-divider" />

                <div>
                  <span className="field__label" style={{ display: 'block', marginBottom: 8 }}>
                    About Photo (max 5 MB, Cloudinary)
                  </span>
                  <div className="landing-photo-manager">
                    {pendingLandingPreview ? (
                      <img
                        src={pendingLandingPreview}
                        alt="Pending About photo preview"
                        className="landing-photo-preview"
                      />
                    ) : form.landingPhoto?.secureUrl ? (
                      <img
                        src={form.landingPhoto.secureUrl}
                        alt="About photo"
                        className="landing-photo-preview"
                      />
                    ) : (
                      <div className="landing-photo-empty">No About photo uploaded yet</div>
                    )}
                    <div className="landing-photo-actions">
                      {pendingLandingPreview ? (
                        <>
                          <button
                            type="button"
                            className="btn btn--primary btn--sm"
                            onClick={() => void handleConfirmLandingUpload()}
                            disabled={uploadingLanding}
                          >
                            {uploadingLanding ? (
                              <Loader2 size={14} className="spin" />
                            ) : (
                              'Confirm Upload'
                            )}
                          </button>
                          <button
                            type="button"
                            className="btn btn--light btn--sm"
                            onClick={handleCancelLandingPreview}
                            disabled={uploadingLanding}
                          >
                            Cancel
                          </button>
                        </>
                      ) : (
                        <>
                          <label className="btn btn--primary btn--sm">
                            <ImagePlus size={14} />
                            {form.landingPhoto ? 'Replace Photo' : 'Choose Photo'}
                            <input
                              type="file"
                              accept="image/*"
                              hidden
                              onChange={handleLandingSelect}
                              disabled={uploadingLanding || !isFirebaseConfigured}
                            />
                          </label>
                          {form.landingPhoto && (
                            <button
                              type="button"
                              className="btn btn--light btn--sm"
                              onClick={() => void handleRemoveLandingPhoto()}
                            >
                              Remove
                            </button>
                          )}
                        </>
                      )}
                    </div>
                  </div>
                </div>

                <div className="settings-grid-2">
                  <label className="field">
                    <span className="field__label">Owner Display Name</span>
                    <input
                      className="input"
                      value={form.ownerName}
                      onChange={(e) => setForm({ ...form, ownerName: e.target.value })}
                    />
                  </label>
                  <label className="field">
                    <span className="field__label">Account Email (Private · Auth only)</span>
                    <input
                      className="input"
                      type="email"
                      value={user?.email ?? ''}
                      readOnly
                      disabled
                    />
                  </label>
                </div>

                <div className="settings-grid-3">
                  <label className="field">
                    <span className="field__label">About greeting</span>
                    <input
                      className="input"
                      value={form.heroGreeting}
                      onChange={(e) => setForm({ ...form, heroGreeting: e.target.value })}
                    />
                  </label>
                  <label className="field">
                    <span className="field__label">Hero First Name</span>
                    <input
                      className="input"
                      value={form.heroNameFirst}
                      onChange={(e) => setForm({ ...form, heroNameFirst: e.target.value })}
                    />
                  </label>
                  <label className="field">
                    <span className="field__label">About last name</span>
                    <input
                      className="input"
                      value={form.heroNameSecond}
                      onChange={(e) => setForm({ ...form, heroNameSecond: e.target.value })}
                    />
                  </label>
                </div>

                <label className="field">
                  <span className="field__label">Hero Description</span>
                  <input
                    className="input"
                    value={form.heroDescription}
                    onChange={(e) => setForm({ ...form, heroDescription: e.target.value })}
                  />
                </label>

                <label className="field">
                  <span className="field__label">About Bio</span>
                  <textarea
                    className="textarea"
                    rows={3}
                    value={form.aboutBio}
                    onChange={(e) => setForm({ ...form, aboutBio: e.target.value })}
                  />
                </label>

                <div>
                  <button
                    type="submit"
                    className="btn btn--primary"
                    disabled={saving || !isFirebaseConfigured}
                  >
                    {saving ? 'Saving…' : 'Save Profile'}
                  </button>
                </div>
              </form>
            )}

            {tab === 'chapters' && (
              <div className="settings-stack">
                <form onSubmit={(e) => void handleAddChapter(e)} className="settings-inline-form">
                  <input
                    className="input"
                    placeholder="Chapter name (e.g. Campus Days)"
                    value={newChapterName}
                    onChange={(e) => setNewChapterName(e.target.value)}
                    required
                  />
                  <input
                    className="input"
                    placeholder="Short description (optional)"
                    value={newChapterDesc}
                    onChange={(e) => setNewChapterDesc(e.target.value)}
                  />
                  <button
                    type="submit"
                    className="btn btn--primary btn--sm"
                    disabled={!isFirebaseConfigured}
                  >
                    <Plus size={15} /> Add
                  </button>
                </form>

                {chapters.length === 0 ? (
                  <p className="settings-muted">No chapters created yet.</p>
                ) : (
                  <ul className="settings-list">
                    {chapters.map((ch) => (
                      <li key={ch.id} className="settings-list__item">
                        <div>
                          <strong>{ch.name}</strong>
                          {ch.description && <p>{ch.description}</p>}
                        </div>
                        <button
                          type="button"
                          className="btn btn--light btn--sm"
                          onClick={() => void handleDeleteChapter(ch.id, ch.name)}
                        >
                          <Trash2 size={14} />
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            )}

            {tab === 'tags' && (
              <div className="settings-stack">
                <form onSubmit={(e) => void handleAddTag(e)} className="settings-inline-form">
                  <input
                    className="input"
                    placeholder="New tag (e.g. refleksi)"
                    value={newTagName}
                    onChange={(e) => setNewTagName(e.target.value)}
                    required
                  />
                  <button
                    type="submit"
                    className="btn btn--primary btn--sm"
                    disabled={!isFirebaseConfigured}
                  >
                    <Plus size={15} /> Add Tag
                  </button>
                </form>

                {tags.length === 0 ? (
                  <p className="settings-muted">No saved tags yet.</p>
                ) : (
                  <div className="tag-chip-list">
                    {tags.map((tag) => (
                      <span key={tag.id} className="tag-chip">
                        #{tag.name}
                        <button
                          type="button"
                          onClick={() => void handleDeleteTag(tag.id)}
                          aria-label={`Delete ${tag.name}`}
                        >
                          <Trash2 size={11} />
                        </button>
                      </span>
                    ))}
                  </div>
                )}
              </div>
            )}

            {tab === 'trash' && (
              <div className="settings-stack">
                <p className="settings-muted" style={{ margin: 0 }}>
                  Deleted entries are hidden from Archive immediately. Permanent deletion also
                  removes cover images and attachments from Cloudinary.
                </p>

                {trashLoading ? (
                  <p className="settings-muted">Loading Trash…</p>
                ) : trashedEntries.length === 0 ? (
                  <p className="settings-muted">Trash is empty.</p>
                ) : (
                  <ul className="settings-list">
                    {trashedEntries.map((entry) => (
                      <li key={entry.id} className="settings-list__item">
                        <div>
                          <strong>{entry.title}</strong>
                          <p>
                            Story date: {formatStoryDate(entry.storyDate)} · {entry.visibility} ·{' '}
                            {entry.wordCount} words
                          </p>
                        </div>
                        <div className="settings-trash-actions">
                          <button
                            type="button"
                            className="btn btn--light btn--sm"
                            onClick={() => void handleRestore(entry)}
                          >
                            <RotateCcw size={14} /> Restore
                          </button>
                          <button
                            type="button"
                            className="btn btn--danger-solid btn--sm"
                            onClick={() => void handlePermanentDelete(entry)}
                          >
                            <Trash2 size={14} /> Delete Forever
                          </button>
                        </div>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            )}

            {tab === 'appearance' && (
              <form onSubmit={(e) => void handleSaveProfile(e)} className="settings-stack">
                <label className="field">
                  <span className="field__label">Reading Column Width</span>
                  <select
                    className="select"
                    value={form.appearance.readingWidth}
                    onChange={(e) =>
                      setForm({
                        ...form,
                        appearance: {
                          ...form.appearance,
                          readingWidth: e.target.value as SiteSettings['appearance']['readingWidth'],
                        },
                      })
                    }
                  >
                    <option value="narrow">Narrow (focused essay)</option>
                    <option value="comfortable">Comfortable (balanced)</option>
                    <option value="wide">Wide (editorial spread)</option>
                  </select>
                </label>

                <label className="field">
                  <span className="field__label">Reading Typography Size</span>
                  <select
                    className="select"
                    value={form.appearance.serifScale}
                    onChange={(e) =>
                      setForm({
                        ...form,
                        appearance: {
                          ...form.appearance,
                          serifScale: e.target.value as SiteSettings['appearance']['serifScale'],
                        },
                      })
                    }
                  >
                    <option value="normal">Standard</option>
                    <option value="large">Large &amp; Airy</option>
                  </select>
                </label>

                <label className="settings-checkbox">
                  <input
                    type="checkbox"
                    checked={form.appearance.showMoodInArchive}
                    onChange={(e) =>
                      setForm({
                        ...form,
                        appearance: {
                          ...form.appearance,
                          showMoodInArchive: e.target.checked,
                        },
                      })
                    }
                  />
                  <span>Display mood labels in Archive</span>
                </label>

                <div>
                  <button
                    type="submit"
                    className="btn btn--primary"
                    disabled={saving || !isFirebaseConfigured}
                  >
                    {saving ? 'Saving…' : 'Save Appearance'}
                  </button>
                </div>
              </form>
            )}

            {tab === 'export' && (
              <div className="settings-stack">
                <p className="settings-muted" style={{ margin: 0 }}>
                  Download a complete portable copy of your journal at any time.
                </p>

                <div className="export-row">
                  <div>
                    <strong>Export JSON Backup</strong>
                    <p>Includes all entries (public, private, drafts, trash), chapters, tags, and site settings.</p>
                  </div>
                  <button
                    type="button"
                    className="btn btn--primary btn--sm"
                    disabled={exporting !== null || !isFirebaseConfigured}
                    onClick={() => void handleExportJson()}
                  >
                    {exporting === 'json' ? (
                      <Loader2 size={14} className="spin" />
                    ) : (
                      <Download size={14} />
                    )}
                    Download JSON
                  </button>
                </div>

                <div className="export-row">
                  <div>
                    <strong>Export Markdown ZIP</strong>
                    <p>Every journal entry exported as a clean `.md` file with YAML frontmatter.</p>
                  </div>
                  <button
                    type="button"
                    className="btn btn--light btn--sm"
                    disabled={exporting !== null || !isFirebaseConfigured}
                    onClick={() => void handleExportZip()}
                  >
                    {exporting === 'zip' ? (
                      <Loader2 size={14} className="spin" />
                    ) : (
                      <FileArchive size={14} />
                    )}
                    Download ZIP
                  </button>
                </div>
              </div>
            )}
          </section>
        </div>
        </main>
      </div>
    </Layout>
  );
}
