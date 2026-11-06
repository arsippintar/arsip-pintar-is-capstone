"""nullable id_label_final + status default TERKLASIFIKASI

Pipeline status dokumen baru (lihat ``app/core/status.py``):

  MENUNGGU → DIPROSES → TERKLASIFIKASI (conf >= threshold)
                       └→ PERLU_TINJAUAN (conf < threshold, label_final NULL)

PERLU_TINJAUAN sengaja tidak mengikat ``id_label_final`` karena user
akan memilih label yang tepat dari halaman Upload. Kolom dibuat
nullable supaya satu baris bisa menyimpan kedua state tanpa perlu
kolom terpisah.

Migration ini:

1. ``dokumen.id_label_final`` → NULL-able (drop NOT NULL).
2. Default ``dokumen.status`` → ``TERKLASIFIKASI`` (untuk kompatibilitas
   data lama; pipeline baru akan menulis status eksplisit).
3. Backfill dokumen existing: jika status lama = ``AKTIF``, set ke
   ``TERKLASIFIKASI`` (semua dokumen lama diasumsikan sudah final).

Revision ID: 4f1d8e3a2c9b
Revises: 208bc6bd696c
Create Date: 2026-09-19 10:30:00
"""

from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = "4f1d8e3a2c9b"
down_revision: Union[str, None] = "208bc6bd696c"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    # 1) Dokumen.status default → TERKLASIFIKASI (kompatibilitas data
    # lama; pipeline baru akan selalu menulis status eksplisit).
    op.alter_column(
        "dokumen",
        "status",
        existing_type=sa.String(length=30),
        nullable=False,
        server_default="TERKLASIFIKASI",
    )

    # 2) dokumen.id_label_final → nullable (untuk dokumen PERLU_TINJAUAN
    # yang belum punya label final).
    op.alter_column(
        "dokumen",
        "id_label_final",
        existing_type=sa.Integer(),
        nullable=True,
    )

    # 3) Backfill dokumen legacy dengan status="AKTIF" → TERKLASIFIKASI.
    op.execute("UPDATE dokumen SET status = 'TERKLASIFIKASI' WHERE status = 'AKTIF'")


def downgrade() -> None:
    # Kembalikan ke kondisi semula: PERLU_TINJAUAN jadi AKTIF dengan label
    # default "Lainnya" supaya tidak violate NOT NULL.
    op.execute(
        "UPDATE dokumen d SET status = 'AKTIF', "
        "id_label_final = COALESCE(d.id_label_final, "
        "(SELECT id_label FROM labels WHERE nama_label = 'Lainnya' LIMIT 1)) "
        "WHERE d.status IN ('MENUNGGU', 'DIPROSES', 'PERLU_TINJAUAN')"
    )
    op.alter_column(
        "dokumen",
        "status",
        existing_type=sa.String(length=30),
        nullable=False,
        server_default="AKTIF",
    )
    op.alter_column(
        "dokumen",
        "id_label_final",
        existing_type=sa.Integer(),
        nullable=False,
    )
