import { useState, type FormEvent } from 'react';
import { EmailAuthProvider, linkWithCredential, updatePassword } from 'firebase/auth';
import { useAuth } from '@/context/AuthContext';
import { auth } from '@/lib/firebase';

function passwordError(error: unknown) {
  const code = error && typeof error === 'object' && 'code' in error ? error.code : '';
  switch (code) {
    case 'auth/requires-recent-login':
    case 'auth/user-token-expired':
      return 'Sign out and sign in again with Google, then retry right away.';
    case 'auth/operation-not-allowed':
      return 'Check that Email/Password is enabled in Firebase Authentication → Sign-in method.';
    case 'auth/weak-password':
    case 'auth/password-does-not-meet-requirements':
      return 'Choose a longer password that meets the Firebase password policy.';
    case 'auth/email-already-in-use':
    case 'auth/credential-already-in-use':
      return 'This email belongs to another account. Check the owner account in Firebase before continuing.';
    case 'auth/provider-already-linked':
      return 'Email login is already linked. Reload this page to change your password.';
    case 'auth/too-many-requests':
      return 'Too many attempts. Please wait before trying again.';
    case 'auth/network-request-failed':
      return 'Check your connection and try again.';
    default:
      return 'Could not save the journal password. Please sign in again and retry.';
  }
}

export function EmailLoginSettings() {
  const { user, isOwner } = useAuth();
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [saved, setSaved] = useState(false);
  if (!isOwner || !user?.email) return null;

  const linked = saved || user.providerData.some(p => p.providerId === EmailAuthProvider.PROVIDER_ID);
  const email = user.email;
  const uid = user.uid;

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving) return;
    const form = event.currentTarget;
    setError('');
    setSaved(false);
    const owner = auth?.currentUser;
    if (!owner || owner.uid !== uid || owner.email !== email) {
      setError('Your session changed. Sign in again before continuing.');
      return;
    }
    const data = new FormData(form);
    const password = data.get('password');
    if (typeof password !== 'string' || !password || password !== data.get('confirm')) {
      setError('The passwords do not match.');
      return;
    }

    setSaving(true);
    try {
      if (linked) {
        await updatePassword(owner, password);
      } else {
        await linkWithCredential(owner, EmailAuthProvider.credential(email, password));
      }
      form.reset();
      setSaved(true);
    } catch (err) {
      setError(passwordError(err));
    } finally {
      setSaving(false);
    }
  }

  return (
    <form className="settings-stack" onSubmit={save}>
      <div>
        <h2 className="serif-title" style={{ margin: 0 }}>Email login</h2>
        <p style={{ marginBottom: 0 }}>
          {linked ? 'This account has a journal password.' : 'Add a password to your existing account.'}
          {' '}Google sign-in will stay available.
        </p>
      </div>
      <label className="field">
        <span className="field__label">Owner email</span>
        <input className="input" type="email" value={email} autoComplete="username" readOnly />
      </label>
      <label className="field">
        <span className="field__label">New journal password</span>
        <input className="input" type="password" name="password" minLength={8}
          autoComplete="new-password" required disabled={saving} aria-describedby="password-help" />
        <small id="password-help">Use at least 8 characters and a different password from your Google account.</small>
      </label>
      <label className="field">
        <span className="field__label">Confirm new password</span>
        <input className="input" type="password" name="confirm" minLength={8}
          autoComplete="new-password" required disabled={saving} />
      </label>
      {error && <div role="alert" className="login-alert">{error}</div>}
      {saved && <div role="status">Saved. You can now sign in with your email and new journal password.</div>}
      <div>
        <button type="submit" className="btn btn--primary" disabled={saving}>
          {saving ? 'Saving…' : linked ? 'Change password' : 'Set password'}
        </button>
      </div>
    </form>
  );
}
