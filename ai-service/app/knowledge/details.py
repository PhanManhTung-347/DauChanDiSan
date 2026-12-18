"""Display only known unit prices, weekly hours and dated inventory snapshots."""

from datetime import date, timedelta

from .search import has


def _money(value: int) -> str:
    return f'{value:,}'.replace(',', '.') + ' đ'


def price(row: dict, people: int) -> str:
    lodging = row.get('type') in ('HOMESTAY', 'KHACH_SAN')
    capacity = row.get('capacity') if lodging else None
    note = f', {capacity} người/phòng' if capacity else ''
    if row.get('price') is None:
        return 'chưa có giá' + note
    value = int(row['price'])
    if value == 0:
        return 'miễn phí (0 đ)' + note
    unit = 'phòng/đêm' if lodging else 'người/bữa' if row.get('type') == 'QUAN_AN' else 'người'
    label = f'{_money(value)}/{unit}{note}'
    if people > 1:
        if not lodging:
            label += f' ({people} người: {_money(people * value)})'
        elif capacity:
            rooms = (people + capacity - 1) // capacity
            label += f' ({rooms} phòng: {_money(rooms * value)}/đêm)'
        else:
            label += ', chưa rõ sức chứa phòng'
    return label


def requested_date(q: str, context: dict, today: str) -> str | None:
    if has(q, 'hom nay|bay gio|luc nay|hien tai'):
        return today
    if has(q, 'mai|ngay kia'):
        return (date.fromisoformat(today) + timedelta(days=2 if has(q, 'ngay kia') else 1)).isoformat()
    return context.get('departure') or None


_DAYS = ('hai|2', 'ba|3', 'tu|4', 'nam|5', 'sau|6', 'bay|7')


def _weekday(q: str) -> int | None:
    if has(q, 'chu nhat|cn'):
        return 7
    for day, label in enumerate(_DAYS, 1):
        if has(q, f'thu (?:{label})'):
            return day
    return None


def hours(row: dict, q: str, target: str | None) -> tuple[str, bool]:
    day = _weekday(q) or (date.fromisoformat(target).isoweekday() if target else None)
    groups = {}
    for window in row.get('hours') or []:
        d = window['day']
        if not day or day == d:
            groups.setdefault(f"{window['open']}–{window['close']}", []).append(d)
    if not groups:
        return ('chưa có giờ mở cửa' + (' cho ngày này' if day else ''), False)
    labels = []
    for window, days in groups.items():
        names = ', '.join('CN' if d == 7 else f'T{d + 1}' for d in sorted(set(days)))
        labels.append(f'{names}: {window}')
    return ('giờ theo lịch: ' + '; '.join(labels), True)


def activity_slots(row: dict, q: str, people: int, today: str, target: str | None) -> tuple[str, bool]:
    day = _weekday(q)
    slots = sorted((s for s in row.get('slots') or [] if s['date'] >= today
                    and (not target or s['date'] == target)
                    and (not day or date.fromisoformat(s['date']).isoweekday() == day)),
                   key=lambda s: (s['date'], s['start']))
    if not slots:
        return ('chưa có dữ liệu khung giờ' + (f' ngày {target}' if target else ' sắp tới'), False)
    enough = [s for s in slots if s['remaining'] >= people]
    if not enough:
        if all(s['remaining'] <= 0 for s in slots):
            return ('các khung giờ đã hết chỗ', True)
        return (f'không có khung giờ đủ chỗ cho {people} người (còn tối đa {max(s["remaining"] for s in slots)} chỗ)', True)
    return ('; '.join(f"{s['date']} {s['start']}–{s['end']}: còn {s['remaining']} chỗ" for s in enough[:2]), True)


def details(row: dict, q: str, context: dict, today: str, compare: bool = False) -> tuple[str, bool]:
    """Return the summary and whether the explicitly requested information is available."""
    people = max(1, context.get('people') or 1)
    kind = row['kind']
    needs_price = has(q, 'gia|ve vao|ve bao nhieu|ve may|tien|phi|bao nhieu dong|bao nhieu vnd|re hon')
    needs_hours = has(q, 'mo cua|dong cua|may gio|gio nao|gio hoat dong|gio tham quan|gio mo|gio dong|dang mo|co mo|con mo|khung gio|gio giac|thoi gian mo|thu [2-7]|chu nhat')
    needs_duration = has(q, 'bao lau|thoi luong|may phut|mat bao nhieu thoi gian|thoi gian tham quan')
    parts = []
    known = True
    if kind in ('activity', 'service') or needs_price or compare or not (needs_hours or needs_duration):
        parts.append(price(row, people))
        if needs_price and row.get('price') is None:
            known = False
    if row.get('duration'):
        parts.append(f"{row['duration']} phút")
    elif needs_duration:
        parts.append('chưa có thời lượng')
        known = False
    if kind == 'activity':
        label, available = activity_slots(row, q, people, today, requested_date(q, context, today))
        parts.append(label)
        if not available and (needs_hours or has(q, 'cho|lich|suat|khung gio|khi nao')):
            known = False
    elif needs_hours or (compare and row.get('hours')):
        label, available = hours(row, q, requested_date(q, context, today))
        parts.append(label)
        known &= available
    return '; '.join(parts), known
