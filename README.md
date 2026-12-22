# Owlleeve — Personal Journal & Blog

Personal journal & editorial blog for Olivia Oktaviani, built on **Firebase Spark** (Auth + Cloud Firestore), **Cloudinary** (signed image uploads), and **Vercel** (hosting + serverless endpoints).

## Architecture

- **Frontend:** React + TypeScript + Vite + React Router + TanStack Query + Fuse.js + JSZip
- **Auth & Database:** Firebase Spark (Firebase Authentication + Cloud Firestore — no Blaze, no Cloud Functions, no Firebase Storage)
- **Media:** Cloudinary Free Plan via Vercel Serverless Functions (`/api/cloudinary/sign` and `/api/cloudinary/delete`)
- **Security:**
  - Owner UID enforced in Firebase Auth (`VITE_OWNER_UID`), Firestore Security Rules (`firestore.rules`), and Vercel serverless endpoints (`OWNER_UID` verified cryptographically against Firebase RS256 ID tokens).
  - Private inline images are intentionally disabled because standard Cloudinary URLs are publicly accessible without authentication.

## Local Setup

1. Install dependencies:
   ```bash
   npm install
   ```
2. Copy `.env.example` to `.env.local` and fill in your `VITE_FIREBASE_*` and `VITE_OWNER_UID` values.
3. For local testing of `/api/cloudinary/*`, run via `vercel dev` with the server-side `CLOUDINARY_*`, `OWNER_UID`, and `FIREBASE_PROJECT_ID` variables configured.
4. Before deploying Firestore rules, replace `REPLACE_WITH_OWNER_UID` in `firestore.rules` with your real Owner UID.
