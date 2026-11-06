"""add semester to users

Revision ID: 52926d952d95
Revises: 4f1d8e3a2c9b
Create Date: 2026-10-16 22:50:53.095618

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

# revision identifiers, used by Alembic.
revision: str = '52926d952d95'
down_revision: Union[str, None] = '4f1d8e3a2c9b'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    # Hanya tambahkan kolom semester
    op.add_column('users_arsip', sa.Column('semester', sa.String(length=10), nullable=True))

def downgrade() -> None:
    # Hanya hapus kolom semester
    op.drop_column('users_arsip', 'semester')
