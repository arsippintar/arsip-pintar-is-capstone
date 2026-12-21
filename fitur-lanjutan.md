Ekstraksi Entitas Akademik Otomatis (Metadata Terstruktur)
Teks OCR yang sudah diekstrak bisa di-parse (pakai regex + rule sederhana) untuk menarik semester, IPK/IPS, SKS, nama kegiatan, atau tanggal terbit sertifikat dan menyimpannya di kolom JSONB. Dampaknya: penamaan file otomatis jadi lebih akurat, filter lebih dalam, dan bisa jadi bahan grafik progres akademik di dashboard.
Deteksi Duplikat Cerdas (SHA-256 + Fuzzy Text)
Simpan hash file asli sebelum kompresi untuk menolak duplikat identik secara instan, plus cek kemiripan teks OCR (misal via pg_trgm di PostgreSQL) untuk memberi peringatan jika dokumen yang sama diunggah ulang dalam versi scan/foto berbeda.
Share Link Berbatas Waktu & Berpassword
Manfaatkan presigned_get_url MinIO atau token JWT khusus untuk membuat tautan berbagi read-only (mis. valid 1 hari/7 hari, opsional password) saat user perlu mengirim berkas KRS/Transkrip/Sertifikat ke dosen, admin, atau rekruter tanpa membuka file dari Drive.
Ekspor Bundel Portofolio / Kelengkapan (ZIP + Manifest)
Pilih beberapa dokumen (misal semua sertifikat + transkrip terbaru), lalu backend menggabungkannya jadi satu file ZIP di RAM lengkap dengan daftar isi PDF/CSV—sangat kepakai untuk syarat beasiswa, yudisium, atau lamaran magang.
Soft-Delete / Trash Bin (30 Hari)
Saat ini DELETE /api/dokumen/{id} langsung hard-delete dari DB dan MinIO. Menambah fitur Tempat Sampah dengan auto-purge terjadwal (mirip pola gdrive_jobs retry yang sudah ada) membuat UX jauh lebih aman untuk dokumen akademik penting.
Audit Log & Riwayat Aktivitas User
Catat aksi sensitif (upload, perubahan label manual, sinkronisasi/putus Drive, buat/revoke API key, buat share link) agar user dan admin punya jejak transparan sekaligus siap untuk standar keamanan produksi.
Feedback Loop / Active Learning dari Koreksi Label
Setiap kali user mengonfirmasi label di antrean PERLU_TINJAUAN atau mengoreksi label salah, simpan pasangan (teks OCR, label benar) ke tabel khusus agar bisa diekspor jadi dataset fine-tuning IndoBERT generasi berikutnya.