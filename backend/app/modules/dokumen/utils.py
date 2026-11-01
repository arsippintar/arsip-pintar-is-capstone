import os
from datetime import datetime

def generate_nama_file_sistem(
    waktu: datetime, 
    kategori: str, 
    nama_file_asli: str, 
    semester: str
) -> str:
    # Ekstrak Tahun dan Bulan (berdasarkan objek waktu yang dikirim)
    yyyy = waktu.strftime("%Y")
    mm = waktu.strftime("%m")
    
    # Menghasilkan Unix Epoch Time dalam milidetik
    epoch_ms = int(waktu.timestamp() * 1000)
    
    # Ambil ekstensi file asli
    _, ext = os.path.splitext(nama_file_asli)
    
    # Bersihkan nama kategori
    kategori_bersih = kategori.replace(" ", "").upper()
    
    return f"{yyyy}_{mm}_SMT-{semester}_{kategori_bersih}_{epoch_ms}{ext}"