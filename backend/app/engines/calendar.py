"""Internal legacy calculations from Zio-Quant 9d7ae84."""
from datetime import date, datetime, time, timedelta, timezone
WIB = timezone(timedelta(hours=7))
LIVE_START = time(9, 0)
LIVE_END = time(17, 40)
# Setelah jam ini candle hari itu dianggap final.
CANDLE_FINAL_TIME = time(16, 15)

# Kalender libur bursa (BEI). Isi ulang tiap tahun. Weekend tidak perlu ditulis.
# 2026: sumber pengumuman BEI No. Peng-00171/BEI.POP/09-2025 (239 hari bursa).
IDX_HOLIDAYS = frozenset(
    date.fromisoformat(d)
    for d in (
        # 2026
        "2026-01-01",  # Tahun Baru
        "2026-01-16",  # Isra Mikraj
        "2026-02-16",  # Cuti bersama Imlek
        "2026-02-17",  # Imlek
        "2026-03-18",  # Cuti bersama Nyepi
        "2026-03-19",  # Nyepi
        "2026-03-20",  # Cuti bersama Idulfitri
        "2026-03-23",  # Cuti bersama Idulfitri
        "2026-03-24",  # Cuti bersama Idulfitri
        "2026-04-03",  # Wafat Yesus Kristus
        "2026-05-01",  # Hari Buruh
        "2026-05-14",  # Kenaikan Yesus Kristus
        "2026-05-15",  # Cuti bersama Kenaikan Yesus Kristus
        "2026-05-27",  # Iduladha
        "2026-05-28",  # Cuti bersama Iduladha
        "2026-06-01",  # Hari Lahir Pancasila
        "2026-06-16",  # Tahun Baru Islam
        "2026-08-17",  # Proklamasi Kemerdekaan
        "2026-08-25",  # Maulid Nabi
        "2026-12-24",  # Cuti bersama Natal
        "2026-12-25",  # Natal
        "2026-12-31",  # Libur bursa akhir tahun
        # 2027: pengumuman BEI 16 Sep 2026 No. Peng-00169/BEI.POP/09-2026 (diperbarui Peng-00171/BEI.POP/09-2026
        # tanggal 17 Sep 2026, hanya perubahan keterangan 6 Mei). 20 hari libur, 241 hari bursa.
        "2027-01-01",  # Tahun Baru
        "2027-01-05",  # Isra Mikraj
        "2027-02-05",  # Cuti bersama Imlek
        "2027-03-08",  # Nyepi
        "2027-03-09",  # Cuti bersama Idulfitri
        "2027-03-10",  # Idulfitri
        "2027-03-11",  # Idulfitri
        "2027-03-12",  # Cuti bersama Idulfitri
        "2027-03-15",  # Cuti bersama Idulfitri
        "2027-03-25",  # Cuti bersama Wafat Yesus Kristus
        "2027-03-26",  # Wafat Yesus Kristus
        "2027-05-06",  # Kenaikan Yesus Kristus
        "2027-05-17",  # Iduladha
        "2027-05-18",  # Cuti bersama Iduladha
        "2027-05-19",  # Cuti bersama Waisak
        "2027-05-20",  # Waisak
        "2027-06-01",  # Hari Lahir Pancasila
        "2027-08-17",  # Proklamasi Kemerdekaan
        "2027-12-24",  # Cuti bersama Natal
        "2027-12-31",  # Libur bursa akhir tahun
    )
)
# Tahun yang kalendernya sudah diisi (untuk peringatan kalau lupa update).
IDX_HOLIDAY_YEARS = frozenset({2026, 2027})


# ----------------------------------------------------------------------
# KALENDER & JAM BURSA
# ----------------------------------------------------------------------
def now_wib():
    return datetime.now(WIB)


def _as_date(d):
    if isinstance(d, str):
        return date.fromisoformat(d.strip()[:10])
    if isinstance(d, datetime):
        return d.date()
    return d


def calendar_is_covered(d):
    """False jika daftar libur untuk tahun itu belum diisi."""
    return _as_date(d).year in IDX_HOLIDAY_YEARS


def calendar_alert(now=None):
    """Pengingat mengisi kalender libur. None kalau aman.
    {"year", "level"}: 'warn' mulai 1 Oktober untuk tahun depan; 'urgent' kalau tahun ini sendiri belum diisi
    atau tahun depan belum diisi pada Desember."""
    now = now or now_wib()
    y = now.year
    if y not in IDX_HOLIDAY_YEARS:
        return {"year": y, "level": "urgent"}
    if y + 1 not in IDX_HOLIDAY_YEARS:
        if now.month == 12:
            return {"year": y + 1, "level": "urgent"}
        if now.month >= 10:
            return {"year": y + 1, "level": "warn"}
    return None


def is_trading_day(d):
    d = _as_date(d)
    return d.weekday() < 5 and d not in IDX_HOLIDAYS


def previous_trading_day(d, include_self=False):
    d = _as_date(d)
    if include_self and is_trading_day(d):
        return d
    for _ in range(40):
        d -= timedelta(days=1)
        if is_trading_day(d):
            return d
    return d


def expected_last_candle_date(now=None):
    """Tanggal candle final terbaru yang seharusnya sudah ada di data."""
    now = now or now_wib()
    today = now.date()
    if is_trading_day(today) and now.time() >= CANDLE_FINAL_TIME:
        return today
    return previous_trading_day(today)


def is_live_window(now=None):
    """Hari bursa buka (Senin-Jumat, bukan libur), jam 09:00 sampai 17:40 WIB."""
    now = now or now_wib()
    return is_trading_day(now.date()) and LIVE_START <= now.time() <= LIVE_END


def candle_is_final(last_candle_date, now=None):
    """Candle terakhir belum final hanya jika itu candle hari ini, hari bursa, sebelum 16:15 WIB."""
    now = now or now_wib()
    last = _as_date(last_candle_date)
    return not (
        last == now.date()
        and is_trading_day(now.date())
        and now.time() < CANDLE_FINAL_TIME
    )
