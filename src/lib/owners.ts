// SHA-256 of the exact Firebase UIDs, mirrored in firestore.rules.
// Call only with a Firebase user or the subject of a verified ID token.
const journalOwners = new Set([
  '0bd41e577216227c2948f7f897327fa249ec8e61cbf6c4938827589f33ba59ad',
  'd03f034b6d8102de36763e6809fed5d7ed60c7959c9bb86354ee5c5e78dc8ef9',
]);

export async function isOwnerUid(uid: string, projectId: string | undefined): Promise<boolean> {
  if (!uid || projectId !== 'owlleeve-journal') return false;
  const digest = await globalThis.crypto.subtle.digest('SHA-256', new TextEncoder().encode(uid));
  const hex = Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, '0')).join('');
  return journalOwners.has(hex);
}
