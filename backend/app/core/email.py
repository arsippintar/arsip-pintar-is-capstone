import html
import logging
from email.message import EmailMessage
from email.utils import formatdate, make_msgid

import aiosmtplib

from app.core.config import settings

logger = logging.getLogger(__name__)

BRAND_COLOR = "#1a73e8"
TEXT_COLOR = "#2b3a4a"


def _domain_from_sender() -> str:
    return settings.SMTP_FROM_EMAIL.split("@", 1)[-1]


def _build_layout(title: str, body_html: str) -> str:
    """Template HTML sederhana: lebar tetap, tabel-friendly, footer jelas."""
    return f"""<!DOCTYPE html>
<html lang="id">
<head><meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1"></head>
<body style="margin:0; padding:0; background-color:#f5f5f5;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background-color:#f5f5f5; padding:24px 0;">
    <tr><td align="center">
      <table role="presentation" width="600" cellspacing="0" cellpadding="0"
             style="max-width:600px; width:100%; background-color:#ffffff; border:1px solid #e0e0e0; border-radius:8px; font-family:Arial, Helvetica, sans-serif;">
        <tr><td style="padding:28px 32px;">
          <h2 style="margin:0 0 16px; color:{TEXT_COLOR}; font-size:20px; text-align:center;">{html.escape(title)}</h2>
          {body_html}
        </td></tr>
        <tr><td style="padding:16px 32px; border-top:1px solid #e0e0e0; color:#888888; font-size:12px; line-height:1.5;">
          Email ini dikirim otomatis oleh {html.escape(settings.PROJECT_NAME)}. Mohon tidak membalas email ini.
        </td></tr>
      </table>
    </td></tr>
  </table>
</body>
</html>"""


def _build_message(to_email: str, subject: str, text_body: str, html_body: str) -> EmailMessage:
    msg = EmailMessage()
    msg["From"] = f"{settings.SMTP_FROM_NAME} <{settings.SMTP_FROM_EMAIL}>"
    msg["To"] = to_email
    msg["Subject"] = subject
    msg["Date"] = formatdate(localtime=True)
    msg["Message-ID"] = make_msgid(domain=_domain_from_sender())
    msg["Auto-Submitted"] = "auto-generated"  # memberi sinyal bahwa ini email otomatis

    msg.set_content(text_body)                          # part 1: plain text
    msg.add_alternative(html_body, subtype="html")      # part 2: HTML
    return msg


async def _send(message: EmailMessage) -> None:
    await aiosmtplib.send(
        message,
        hostname=settings.SMTP_HOST,
        port=settings.SMTP_PORT,
        username=settings.SMTP_USER,
        password=settings.SMTP_PASS,
        start_tls=not settings.SMTP_SECURE,  # TLS untuk port 587
        use_tls=settings.SMTP_SECURE,        # SSL untuk port 465
        timeout=15,
    )


async def send_otp_email(to_email: str, otp_code: str, purpose: str = "Aktivasi Akun") -> None:
    safe_purpose = html.escape(purpose)
    safe_otp = html.escape(otp_code)

    subject = f"Kode OTP {purpose} - {settings.PROJECT_NAME}"

    text_body = (
        f"Verifikasi Identitas {settings.PROJECT_NAME}\n\n"
        f"Gunakan kode OTP berikut untuk melanjutkan proses {purpose}:\n\n"
        f"{otp_code}\n\n"
        "Kode ini berlaku selama 10 menit.\n"
        "Jangan bagikan kode ini kepada siapa pun, termasuk pihak yang mengaku dari tim kami.\n"
        "Jika Anda tidak merasa meminta kode ini, abaikan email ini."
    )

    body_html = f"""
      <p style="margin:0 0 12px; color:{TEXT_COLOR}; font-size:15px; line-height:1.6;">
        Gunakan kode OTP berikut untuk melanjutkan proses <b>{safe_purpose}</b>:
      </p>
      <div style="background-color:#f4f6f8; padding:16px; text-align:center; border-radius:6px; margin:20px 0;">
        <span style="font-size:28px; font-weight:bold; letter-spacing:6px; color:{BRAND_COLOR};">{safe_otp}</span>
      </div>
      <p style="margin:0 0 8px; color:#666666; font-size:13px; line-height:1.6;">
        Kode ini berlaku selama 10 menit. Jangan bagikan kode ini kepada siapa pun.
      </p>
      <p style="margin:0; color:#666666; font-size:13px; line-height:1.6;">
        Jika Anda tidak merasa meminta kode ini, abaikan email ini.
      </p>
    """

    message = _build_message(
        to_email=to_email,
        subject=subject,
        text_body=text_body,
        html_body=_build_layout("Verifikasi Identitas", body_html),
    )
    await _send(message)


# Alias agar kompatibel dengan router yang memanggil send_email_otp
async def send_email_otp(to_email: str, otp: str, purpose: str = "Aktivasi Akun") -> None:
    await send_otp_email(to_email=to_email, otp_code=otp, purpose=purpose)


async def send_email_change_magic_link(to_email: str, magic_link: str) -> None:
    subject = f"Konfirmasi Perubahan Email - {settings.PROJECT_NAME}"

    text_body = (
        f"Konfirmasi Perubahan Email\n\n"
        f"Kami menerima permintaan untuk mengubah alamat email akun {settings.PROJECT_NAME} Anda ke {to_email}.\n\n"
        f"Buka tautan berikut untuk mengonfirmasi perubahan email Anda:\n{magic_link}\n\n"
        "Tautan ini berlaku selama 15 menit.\n"
        "Jika Anda tidak merasa melakukan permintaan ini, abaikan saja email ini."
    )

    safe_email = html.escape(to_email)
    safe_link = html.escape(magic_link, quote=True)

    body_html = f"""
      <p style="margin:0 0 12px; color:{TEXT_COLOR}; font-size:15px; line-height:1.6;">
        Kami menerima permintaan untuk mengubah alamat email akun {html.escape(settings.PROJECT_NAME)} Anda ke <b>{safe_email}</b>.
      </p>
      <p style="margin:0 0 4px; color:{TEXT_COLOR}; font-size:15px; line-height:1.6;">
        Klik tombol di bawah ini untuk mengonfirmasi perubahan email Anda:
      </p>
      <div style="text-align:center; margin:28px 0;">
        <a href="{safe_link}" style="background-color:{BRAND_COLOR}; color:#ffffff; padding:12px 24px;
           text-decoration:none; border-radius:6px; font-weight:bold; display:inline-block;">
          Konfirmasi Email Baru
        </a>
      </div>
      <p style="margin:0 0 8px; color:#666666; font-size:13px; line-height:1.6;">
        Jika tombol tidak berfungsi, salin tautan berikut ke browser Anda:<br>
        <a href="{safe_link}" style="color:{BRAND_COLOR}; word-break:break-all;">{safe_link}</a>
      </p>
      <p style="margin:0; color:#666666; font-size:12px; line-height:1.6;">
        Tautan ini berlaku selama 15 menit. Jika Anda tidak merasa melakukan permintaan ini, abaikan saja email ini.
      </p>
    """

    message = _build_message(
        to_email=to_email,
        subject=subject,
        text_body=text_body,
        html_body=_build_layout("Konfirmasi Perubahan Email", body_html),
    )
    await _send(message)