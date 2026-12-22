import { Link, useParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { ArrowLeft } from 'lucide-react';
import { Layout } from '@/components/Layout';
import { EntryEditor } from '@/components/EntryEditor';
import { getEntryById } from '@/services/entries';
import { isFirebaseConfigured } from '@/lib/firebase';

export function EditPage() {
  const { id = '' } = useParams();

  const { data: entry, isLoading } = useQuery({
    queryKey: ['entry-by-id', id],
    enabled: Boolean(id) && isFirebaseConfigured,
    queryFn: () => getEntryById(id),
  });

  return (
    <Layout tone="navy">
      <div className="archive-atmosphere">
        <div className="archive-atmosphere__grain" aria-hidden="true" />

        <main className="page-content archive-stage editor-page">
          <div className="editor-page__header">
            <Link to="/archive" className="entry-back-link" style={{ marginBottom: 10 }}>
              <ArrowLeft size={15} /> Back to Archive
            </Link>
            <h1 className="serif-title archive-display">Edit entry</h1>
          </div>

          {isLoading ? (
            <p className="archive-lead-note">Loading entry…</p>
          ) : !entry ? (
            <div className="archive-empty-note">
              <p>Entry not found.</p>
            </div>
          ) : (
            <EntryEditor key={entry.id} mode="edit" initialEntry={entry} />
          )}
        </main>
      </div>
    </Layout>
  );
}
