"""add_pg_trgm_and_fuzzy_search_indexes

Revision ID: 3a1b2c3d4e5f
Revises: 281dabccfe83
Create Date: 2026-10-31

"""
from typing import Sequence, Union
from alembic import op
import sqlalchemy as sa

# revision identifiers
revision: str = '3a1b2c3d4e5f'
down_revision: Union[str, None] = '281dabccfe83' # ID dari migrasi sebelumnya (17102026-004609)[cite: 12]
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    # 1. Aktifkan ekstensi PostgreSQL untuk fuzzy/trigram matching & unaccent
    op.execute("CREATE EXTENSION IF NOT EXISTS pg_trgm;")
    op.execute("CREATE EXTENSION IF NOT EXISTS unaccent;")

    # 2. Buat indeks GIN Trigram pada kolom teks_ocr_raw untuk pencarian kemiripan kata (%)
    op.execute(
        "CREATE INDEX IF NOT EXISTS ix_metadata_ocr_ai_trgm "
        "ON metadata_ocr_ai USING GIN (teks_ocr_raw gin_trgm_ops);"
    )


def downgrade() -> None:
    # Rollback indeks jika dilakukan downgrade
    op.execute("DROP INDEX IF EXISTS ix_metadata_ocr_ai_trgm;")