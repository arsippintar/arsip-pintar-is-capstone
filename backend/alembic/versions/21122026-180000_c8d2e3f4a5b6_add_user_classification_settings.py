"""add user classification settings and custom categories

Revision ID: c8d2e3f4a5b6
Revises: b7c1d2e3f4a5
Create Date: 2026-12-21 18:00:00.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

# revision identifiers, used by Alembic.
revision: str = 'c8d2e3f4a5b6'
down_revision: Union[str, None] = 'b7c1d2e3f4a5'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    # Preferensi mode klasifikasi per user (model sistem vs keyword OCR).
    op.create_table(
        'user_classification_settings',
        sa.Column('id_user', sa.UUID(), nullable=False),
        sa.Column('mode', sa.String(length=20), nullable=False, server_default='MODEL'),
        sa.Column('min_keyword_percent', sa.Float(), nullable=False, server_default='40.0'),
        sa.Column('created_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
        sa.Column('updated_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
        sa.ForeignKeyConstraint(['id_user'], ['users_arsip.id'], ondelete='CASCADE'),
        sa.PrimaryKeyConstraint('id_user'),
    )

    # Kategori klasifikasi tambahan milik user + daftar keyword-nya.
    op.create_table(
        'user_custom_categories',
        sa.Column('id', sa.UUID(), nullable=False),
        sa.Column('id_user', sa.UUID(), nullable=False),
        sa.Column('nama', sa.String(length=100), nullable=False),
        sa.Column('keywords', sa.JSON(), nullable=False, server_default=sa.text("'[]'::json")),
        sa.Column('is_active', sa.Boolean(), nullable=False, server_default=sa.true()),
        sa.Column('created_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
        sa.Column('updated_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
        sa.ForeignKeyConstraint(['id_user'], ['users_arsip.id'], ondelete='CASCADE'),
        sa.PrimaryKeyConstraint('id'),
        sa.UniqueConstraint('id_user', 'nama', name='uq_user_custom_category_nama'),
    )
    op.create_index(
        op.f('ix_user_custom_categories_id_user'),
        'user_custom_categories',
        ['id_user'],
        unique=False,
    )

    # Jejak penilaian keyword per dokumen (supaya user bisa melihat
    # kategori mana yang menang + persentase keyword yang cocok).
    op.create_table(
        'dokumen_klasifikasi_rincian',
        sa.Column('id', sa.UUID(), nullable=False),
        sa.Column('id_dokumen', sa.UUID(), nullable=False),
        sa.Column('id_user', sa.UUID(), nullable=False),
        sa.Column('mode', sa.String(length=20), nullable=False),
        sa.Column('kategori_terpilih', sa.String(length=100), nullable=True),
        sa.Column('persen_kecocokan', sa.Float(), nullable=False, server_default='0.0'),
        sa.Column('keyword_cocok', sa.JSON(), nullable=False, server_default=sa.text("'[]'::json")),
        sa.Column('rincian_kategori', sa.JSON(), nullable=False, server_default=sa.text("'[]'::json")),
        sa.Column('created_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
        sa.ForeignKeyConstraint(['id_dokumen'], ['dokumen.id'], ondelete='CASCADE'),
        sa.ForeignKeyConstraint(['id_user'], ['users_arsip.id'], ondelete='CASCADE'),
        sa.PrimaryKeyConstraint('id'),
    )
    op.create_index(
        op.f('ix_dokumen_klasifikasi_rincian_id_dokumen'),
        'dokumen_klasifikasi_rincian',
        ['id_dokumen'],
        unique=False,
    )


def downgrade() -> None:
    op.drop_index(
        op.f('ix_dokumen_klasifikasi_rincian_id_dokumen'),
        table_name='dokumen_klasifikasi_rincian',
    )
    op.drop_table('dokumen_klasifikasi_rincian')

    op.drop_index(op.f('ix_user_custom_categories_id_user'), table_name='user_custom_categories')
    op.drop_table('user_custom_categories')

    op.drop_table('user_classification_settings')
