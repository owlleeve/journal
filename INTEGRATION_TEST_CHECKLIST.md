# Integration Test Checklist — Owlleeve (Firebase Spark + Cloudinary + Vercel)

Jalankan checklist ini setelah `.env.local` (atau Vercel Environment Variables) dan `firestore.rules` (dengan UID Owner asli) sudah dikonfigurasi.

## 1. Autentikasi Owner (Google & Email/Password)
- [ ] Buka `/login` dan login menggunakan akun **Google** milik Owner (`VITE_OWNER_UID`). Pastikan berhasil masuk dan diarahkan ke `/archive`, tombol `Write`, `Insights`, dan `Settings` muncul di navbar.
- [ ] Sign out, lalu login kembali menggunakan **Email/Password** akun Owner yang sama. Pastikan sesi Owner aktif normal.

## 2. Penolakan Akun Non-Owner
- [ ] Di `/login`, coba login menggunakan akun Google atau Email/Password lain (UID ≠ `VITE_OWNER_UID`).
- [ ] Pastikan aplikasi langsung melakukan `signOut`, menampilkan pesan penolakan akses, dan tidak dapat membuka `/write`, `/edit/:id`, `/insights`, atau `/settings`.

## 3. Akses Guest pada Entry Public
- [ ] Dalam kondisi belum login (Guest / Incognito), buka `/archive`.
- [ ] Pastikan entri `Public` menampilkan cover photo, judul, excerpt, tanggal, dan tautan baca.
- [ ] Klik entri `Public` dan pastikan `/entry/:slug` menampilkan isi Markdown secara lengkap.

## 4. Keamanan Preview Private & Blokir Konten
- [ ] Dalam kondisi Guest, periksa entri `Private` di `/archive`: hanya menampilkan cover photo (dengan veil lock), judul, tanggal, dan badge `Private` — **tanpa** excerpt, **tanpa** tags, dan **tanpa** tautan ke konten.
- [ ] Akses langsung `/entry/<private-slug>` sebagai Guest: pastikan halaman menampilkan **Private Gate** (*"This entry is private"*) dan tidak ada data konten di Network response.
- [ ] Verifikasi di Firestore Rules Playground bahwa Guest mendapat `PERMISSION_DENIED` saat membaca langsung dokumen `entries/{privateId}`, `entries/{draftId}`, dan `entries/{trashedId}`.

## 5. CRUD Entry & Autosave
- [ ] Sebagai Owner, buat entry baru di `/write`, ketik judul & isi Markdown, tunggu ~2.5 detik, dan pastikan indikator autosave berubah dari `Saved locally` → `Syncing to Firestore` → `Saved`.
- [ ] Reload halaman dan pastikan perubahan tetap tersimpan.
- [ ] Ubah isi di `/edit/:id` dan publish. Pastikan `entryPreviews/{id}` ikut tersinkronisasi.
- [ ] Ubah visibility dari `Public` ke `Private`: pastikan `entryPreviews/{id}` langsung menyetel `excerpt: null` dan `tags: []`.

## 6. Upload & Penggantian Cover Image
- [ ] Di `/write` atau `/edit/:id`, pilih file gambar > 5 MB → pastikan ditolak sebelum upload.
- [ ] Pilih gambar valid (≤ 5 MB) → pastikan preview lokal muncul sebelum upload, klik **Confirm Upload**.
- [ ] Verifikasi gambar terunggah ke folder Cloudinary `owlleeve/covers/<entryId>/` (terkompresi ≤ 1200px) dan tampil di Archive.
- [ ] Ganti cover image dengan foto baru → pastikan foto baru tersimpan di Firestore terlebih dahulu dan foto lama terhapus dari Cloudinary.

## 7. Penggantian Landing Photo
- [ ] Di `/settings` → **Profile & Landing**, pilih foto baru → pastikan preview lokal muncul, klik **Confirm Upload**.
- [ ] Buka `/` (Landing Page) dan pastikan foto latar langsung berubah tanpa hardcode.
- [ ] Ganti sekali lagi → pastikan foto lama terhapus dari folder Cloudinary `owlleeve/site/`.

## 8. Trash, Restore & Permanent Delete
- [ ] Pindahkan entry ke **Trash** dari editor → pastikan entri langsung hilang dari `/archive` (dokumen `entryPreviews/{id}` terhapus).
- [ ] Buka `/settings` → **Trash** → klik **Restore** → pastikan entri kembali tampil di `/archive`.
- [ ] Pindahkan lagi ke Trash, lalu klik **Delete Forever** dan konfirmasi → pastikan dokumen di Firestore terhapus **dan** cover/lampiran ikut terhapus di Cloudinary.

## 9. Proteksi Gagal Simpan Saat Mengganti Gambar
- [ ] Simulasikan kegagalan simpan Firestore (misalnya memutus jaringan tepat setelah memilih foto atau menggunakan DevTools offline setelah tahap upload):
- [ ] Pastikan foto lama **tidak** terhapus dari Cloudinary dan referensi foto lama tetap utuh tanpa broken image.

## 10. Keamanan Endpoint Serverless `/api/cloudinary/*`
- [ ] Kirim `POST /api/cloudinary/sign` **tanpa** header `Authorization` → harus ditolak `401`.
- [ ] Kirim `POST /api/cloudinary/sign` dengan token akun **non-Owner** → harus ditolak `403`.
- [ ] Kirim `POST /api/cloudinary/sign` dengan `scope: "entry-inline-private"` (meski dengan token Owner) → harus ditolak `403`.
- [ ] Kirim `POST /api/cloudinary/sign` dengan `fileSize: 6000000` atau `mimeType: "application/pdf"` → harus ditolak `413` / `400`.
- [ ] Kirim `POST /api/cloudinary/delete` dengan `publicId: "other-folder/photo"` atau `"owlleeve/../secret"` → harus ditolak `400`.
