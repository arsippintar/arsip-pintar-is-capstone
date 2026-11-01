"""Konstanta status dokumen (PRD Modul 1 + Modul 3).

State machine dokumen di pipeline RAM-First::

    (file masuk) ─▶ MENUNGGU     ─ antrian masuk
                  ▼
                  DIPROSES     ─ OCR + kompresi berjalan
                  ▼
           ┌──────┴───────┐
           ▼              ▼
      TERKLASIFIKASI  PERLU_TINJAUAN
      (conf ≥ θ)       (conf < θ, label_final dikosongkan,
       masuk halaman    tunggu koreksi user di halaman Upload)
       Dokumen)

Status lain:
- DIHAPUS  : soft-delete (lihat ``crud.soft_delete_dokumen``)
"""

from __future__ import annotations

# 4 status pipeline + 1 status soft-delete (legacy). String stabil —
# nilai dipakai FE sebagai discriminator UI.
MENUNGGU = "MENUNGGU"
DIPROSES = "DIPROSES"
TERKLASIFIKASI = "TERKLASIFIKASI"
PERLU_TINJAUAN = "PERLU_TINJAUAN"
DIHAPUS = "DIHAPUS"

# Set status yang dipakai engine. ``DIHAPUS`` bukan bagian alur upload,
# hanya dipakai saat soft-delete.
PIPELINE_STATUSES = frozenset({MENUNGGU, DIPROSES, TERKLASIFIKASI, PERLU_TINJAUAN})
ALL_STATUSES = frozenset({MENUNGGU, DIPROSES, TERKLASIFIKASI, PERLU_TINJAUAN, DIHAPUS})
