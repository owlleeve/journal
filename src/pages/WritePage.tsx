import { Link } from 'react-router-dom';
import { ArrowLeft } from 'lucide-react';
import { Layout } from '@/components/Layout';
import { EntryEditor } from '@/components/EntryEditor';

export function WritePage() {
  return (
    <Layout tone="navy">
      <div className="archive-atmosphere">
        <div className="archive-atmosphere__grain" aria-hidden="true" />

        <main className="page-content archive-stage editor-page">
          <div className="editor-page__header">
            <Link to="/archive" className="entry-back-link" style={{ marginBottom: 10 }}>
              <ArrowLeft size={15} /> Back to Archive
            </Link>
            <h1 className="serif-title archive-display">Write</h1>
            <p className="archive-lead-note">
              Saved locally as you type and synced to Firestore automatically.
            </p>
          </div>

          <EntryEditor mode="create" />
        </main>
      </div>
    </Layout>
  );
}
