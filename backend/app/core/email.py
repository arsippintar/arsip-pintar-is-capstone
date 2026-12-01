import logging
from email.message import EmailMessage
import aiosmtplib

from app.core.config import settings

logger = logging.getLogger(__name__)


async def send_otp_email(to_email: str, otp_code: str, purpose: str = "Aktivasi Akun"):
    message = EmailMessage()
    message["From"] = f"{settings.SMTP_FROM_NAME} <{settings.SMTP_FROM_EMAIL}>"
    message["To"] = to_email
    message["Subject"] = f"[{settings.PROJECT_NAME}] Kode Verifikasi OTP - {purpose}"

    html_content = f"""
    <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto; padding: 20px; border: 1px solid #e0e0e0; border-radius: 8px;">
        <h2 style="color: #2b3a4a; text-align: center;">Verifikasi Identitas Arsip Pintar</h2>
        <p>Gunakan kode OTP berikut untuk melanjutkan proses <b>{purpose}</b>:</p>
        <div style="background-color: #f4f6f8; padding: 15px; text-align: center; border-radius: 6px; margin: 20px 0;">
            <span style="font-size: 28px; font-weight: bold; letter-spacing: 6px; color: #1a73e8;">{otp_code}</span>
        </div>
        <p style="color: #666; font-size: 13px;">Kode ini berlaku selama 10 menit. Jangan bagikan kode ini kepada siapa pun.</p>
    </div>
    """
    message.add_alternative(html_content, subtype="html")

    await aiosmtplib.send(
        message,
        hostname=settings.SMTP_HOST,
        port=settings.SMTP_PORT,
        username=settings.SMTP_USER,
        password=settings.SMTP_PASS,
        start_tls=not settings.SMTP_SECURE,  # TLS aktif untuk port 587
        use_tls=settings.SMTP_SECURE,        # SSL aktif jika port 465
    )


# Alias agar kompatibel dengan router yang memanggil send_email_otp
async def send_email_otp(to_email: str, otp: str, purpose: str = "Aktivasi Akun") -> None:
    await send_otp_email(to_email=to_email, otp_code=otp, purpose=purpose)

async def send_email_change_magic_link(to_email: str, magic_link: str) -> None:
    message = EmailMessage()
    message["From"] = f"{settings.SMTP_FROM_NAME} <{settings.SMTP_FROM_EMAIL}>"
    message["To"] = to_email
    message["Subject"] = f"[{settings.PROJECT_NAME}] Konfirmasi Perubahan Alamat Email"

    html_content = f"""
    <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto; padding: 20px; border: 1px solid #e0e0e0; border-radius: 8px;">
        <h2 style="color: #2b3a4a; text-align: center;">Konfirmasi Perubahan Email</h2>
        <p>Kami menerima permintaan untuk mengubah alamat email akun Arsip Pintar Anda ke <b>{to_email}</b>.</p>
        <p>Klik tombol di bawah ini untuk mengonfirmasi perubahan email Anda:</p>
        <div style="text-align: center; margin: 28px 0;">
            <a href="{magic_link}" style="background-color: #1a73e8; color: #ffffff; padding: 12px 24px; text-decoration: none; border-radius: 6px; font-weight: bold; display: inline-block;">
                Konfirmasi Email Baru
            </a>
        </div>
        <p style="color: #666; font-size: 13px;">Atau salin tautan berikut ke browser Anda:<br><a href="{magic_link}">{magic_link}</a></p>
        <p style="color: #666; font-size: 12px; margin-top: 20px;">Tautan ini berlaku selama 15 menit. Jika Anda tidak merasa melakukan permintaan ini, abaikan saja email ini.</p>
    </div>
    """
    message.add_alternative(html_content, subtype="html")

    await aiosmtplib.send(
        message,
        hostname=settings.SMTP_HOST,
        port=settings.SMTP_PORT,
        username=settings.SMTP_USER,
        password=settings.SMTP_PASS,
        start_tls=not settings.SMTP_SECURE,
        use_tls=settings.SMTP_SECURE,
    )