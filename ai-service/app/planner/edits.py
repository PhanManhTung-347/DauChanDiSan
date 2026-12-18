"""Conservative edits: only commit a revision after rechecking the whole proposal."""

import re

from .domain import (Clarify, Stop, amount, category, key, minute, normalize, point_key)
from .schedule import at_time, rank
from .domain import day_date, sessions
from dataclasses import replace

ORDINALS = 'khong mot hai ba bon nam sau bay tam chin muoi'.split()
NUMBER = r'(?:\d{1,3}|dau(?: tien)?|nhat|mot|hai|ba|bon|tu|nam|sau|bay|tam|chin|muoi|cuoi)'
ACTION = re.compile(r'\b(loai bo|bo|xoa|loai|doi|thay(?: the)?)\b')
HELP = ('Bạn muốn chỉnh điểm nào? Ví dụ: “bỏ điểm thứ hai ngày 2”, '
        '“bỏ bữa trưa ngày 1” hoặc “đổi khách sạn rẻ hơn”.')
STALE = 'Lịch cũ có điểm không còn phù hợp với dữ liệu hiện tại. Bạn muốn lập lại lịch không?'


def number(word: str, last: int) -> int:
    if word.isdigit():
        return int(word)
    if word in ORDINALS:
        return ORDINALS.index(word)
    return {'cuoi': last, 'tu': 4}.get(word, 1)


def targets(text: str, previous: list[dict], rows: dict, days: int) -> list[dict]:
    day_words = re.findall(rf'\b(?:ngay|dem) (?:thu )?({NUMBER})\b', text)
    if len(day_words) > 1:
        raise Clarify(HELP)
    day = number(day_words[0], days) if day_words else None
    pool = [p for p in previous if day is None or p['ngay'] == day]
    if not pool:
        raise Clarify('Ngày này chưa có điểm trong lịch. Bạn muốn chỉnh ngày nào?')
    if re.search(r'\b(gan|sang khu|chuyen|doi gio|doi ngay|buoi|them|thoi gian|giu nguyen gia|'
                 r'va|hoac|thanh|bang|voi|gio|giu lai)\b', text):
        raise Clarify(HELP)
    if len(re.findall(r'\b(diem|bua|khach san|homestay|trai nghiem)\b', text)) > 1:
        raise Clarify(HELP)
    names = [p for p in pool if f" {normalize(rows[point_key(p)]['name'])} " in f' {text} ']
    ordinal = re.search(rf'\bdiem (?:so |thu )?({NUMBER})\b', text)
    meal = re.search(r'\b(?:bua|an)(?: an)? (sang|trua|toi)\b', text)
    lodging = re.search(r'\b(khach san|homestay|cho nghi|cho o|noi nghi|luu tru)\b', text)
    if sum(bool(x) for x in (ordinal, meal, lodging)) > 1:
        raise Clarify(HELP)
    if names:
        pool = names
    elif ordinal:
        if day is None and days > 1:
            raise Clarify('Bạn muốn sửa điểm của ngày nào?')
        i = number(ordinal[1], len(pool))
        pool = pool[i-1:i] if i > 0 else []
    elif meal:
        start = {'sang': 420, 'trua': 720, 'toi': 1080}[meal[1]]
        pool = [p for p in pool if category(rows[point_key(p)]) == 'food' and minute(p.get('gio')) == start]
    elif lodging:
        pool = [p for p in pool if category(rows[point_key(p)]) == 'lodging']
    elif 'trai nghiem' in text:
        pool = [p for p in pool if p.get('traiNghiemId')]
    elif re.search(r'\b(diem|di san|di tich)\b', text) and day and not re.search(r'\b(do|nay|kia)\b', text):
        pool = [p for p in pool if p.get('diSanId')]
    else:
        raise Clarify(HELP)
    if not pool:
        raise Clarify('Không tìm thấy điểm tương ứng trong lịch. Bạn muốn chỉnh điểm nào?')
    if len(pool) != 1 and not (lodging and len(set(map(point_key, pool))) == 1 and day is None):
        raise Clarify('Có nhiều điểm phù hợp. Bạn muốn chỉnh điểm của ngày nào?')
    return pool


def restore(previous: list[dict], rows: dict, allowed: list[dict], ctx: dict,
            warnings: list[str], strict: bool) -> list[Stop]:
    """Never trust a persisted price, name, duration, or slot availability."""
    active = {key(r) for r in allowed}
    stops = []
    used = set()
    for p in previous:
        k = point_key(p)
        day, order = p.get('ngay'), p.get('thuTu')
        start = minute(p.get('gio'))
        if day not in range(1, ctx['days'] + 1) or order not in range(1, 101) or (day, order) in used:
            raise Clarify(STALE)
        used.add((day, order))
        s = at_time(rows[k], ctx, day, start, order) if k in active and start is not None else None
        if not s or not s.fits(stops):
            if strict or k not in rows or rows[k]['kind'] != 'activity':
                raise Clarify(STALE)
            warnings.append(f'Ngày {day}: đã bỏ ca trải nghiệm không còn phù hợp giờ hoặc sức chứa.')
            continue
        stops.append(s)
    return stops


def revise(text: str, previous: list[dict], rows: dict, allowed: list[dict],
           ctx: dict, warnings: list[str]) -> tuple[list[Stop], str]:
    if not previous:
        raise Clarify('Chưa có lịch để sửa. Bạn muốn đi đâu, trong bao nhiêu ngày?')
    if any(point_key(p) not in rows for p in previous):
        raise Clarify(STALE)
    previous = sorted(previous, key=lambda p: (p['ngay'], p['thuTu']))
    verbs = list(ACTION.finditer(text))
    if len(verbs) != 1 or re.search(r'\b(khong|dung|cho|chua) (bo|xoa|doi|thay|loai)\b', text):
        raise Clarify(HELP)
    verb = verbs[0]
    target = text[verb.end():].strip()
    if not re.search(r'\b(ngay|dem)\b', target) and 'giu' not in text:
        target = text
    selected = targets(target, previous, rows, ctx['days'])
    original = rows[point_key(selected[0])]
    remove = verb[1] in ('bo', 'loai bo', 'xoa', 'loai')
    if original['kind'] == 'place':
        selected.extend(p for p in previous if p.get('traiNghiemId') and
                        rows[point_key(p)].get('placeId') == original['id'])
    keep = [p for p in previous if p not in selected]
    stops = restore(keep, rows, allowed, ctx, warnings, strict=True)
    if remove:
        if not stops:
            raise Clarify('Đây là điểm cuối cùng. Bạn muốn lập một lịch khác không?')
        message = f"Đã bỏ {original['name']} khỏi lịch."
    else:
        if 'sang' in target and not re.search(r'\b(?:bua|an) sang\b', target):
            raise Clarify(HELP)
        group = category(original)
        if group == 'activities':
            raise Clarify('Bạn muốn bỏ trải nghiệm hay lập lại lịch theo ca khác?')
        cheaper = bool(re.search(r'\b(re hon|thap hon|it tien hon|tiet kiem)\b', text))
        cost = amount(original, ctx['people'])
        others = {key(s.row) for s in stops if s.row['kind'] == 'place'}
        choices = [r for r in allowed if category(r) == group and key(r) != key(original)
                   and key(r) not in others and amount(r, ctx['people']) is not None]
        if original['kind'] == 'service' and original.get('area'):
            choices = [r for r in choices if normalize(r.get('area')) == normalize(original['area'])]
        if cheaper:
            if cost is None:
                raise Clarify('Chưa có giá cũ để so sánh. Bạn muốn đổi mà không so giá không?')
            choices = [r for r in choices if amount(r, ctx['people']) < cost]
        for row in sorted(choices, key=lambda r: rank(r, ctx, original)):
            replacements = []
            for p in selected:
                if point_key(p) != key(original):
                    continue  # an experience cannot move to an unrelated place
                start = minute(p.get('gio'))
                if start is None:
                    raise Clarify(STALE)
                new = at_time(row, ctx, p['ngay'], start, p['thuTu'])
                if not new or not new.fits(stops + replacements):
                    break
                replacements.append(new)
            else:
                stops.extend(replacements)
                message = f"Đã đổi {original['name']} thành {row['name']}."
                break
        else:
            label = {'lodging': 'chỗ nghỉ', 'food': 'quán ăn', 'tickets': 'di sản'}[group]
            condition = ' rẻ hơn' if cheaper else ' khác có giá'
            raise Clarify(f'Chưa có {label}{condition} phù hợp trong khu vực. Lịch cũ chưa thay đổi.')
    if original['kind'] == 'place' and len(selected) > 1:
        warnings.append('Đã bỏ cả ca trải nghiệm gắn với di sản cũ.')
    # A single meal/night removal does not ban the same business on other days.
    if not any(key(s.row) == key(original) for s in stops):
        ctx['excluded'] = list(dict.fromkeys([*(ctx.get('excluded') or []), key(original)]))
    return sorted(stops, key=lambda s: (s.day, s.order)), message


def add_activity(text: str, previous: list[dict], rows: dict, allowed: list[dict],
                 ctx: dict, warnings: list[str]) -> tuple[list[Stop], str]:
    if not previous:
        raise Clarify('Chưa có lịch để thêm trải nghiệm. Bạn muốn đi đâu trước?')
    if any(point_key(p) not in rows for p in previous):
        raise Clarify(STALE)
    day_words = re.findall(rf'\bngay (?:thu )?({NUMBER})\b', text)
    if len(day_words) > 1:
        raise Clarify('Bạn muốn thêm trải nghiệm vào ngày nào?')
    day = number(day_words[0], ctx['days']) if day_words else 1
    if day not in range(1, ctx['days'] + 1):
        raise Clarify(f'Lịch hiện tại chỉ có {ctx["days"]} ngày. Bạn muốn thêm vào ngày nào?')
    when = day_date(ctx, day)
    if not when:
        raise Clarify('Cần ngày khởi hành để đối chiếu ca trải nghiệm còn chỗ. Bạn đi ngày nào?')
    stops = restore(previous, rows, allowed, ctx, warnings, strict=True)
    busy = [s for s in stops if s.day == day]
    existing = {key(s.row) for s in stops if s.row['kind'] == 'activity'}
    activities = [r for r in allowed if r['kind'] == 'activity' and key(r) not in existing]
    named = [r for r in activities if f" {normalize(r['name'])} " in f' {text} '
             or any(w in normalize(r['name']) for w in ('gom', 'non', 'den long') if w in text)]
    requested = [w for w in ('gom', 'non', 'den long') if re.search(rf'\b{w}\b', text)]
    if requested and not named:
        raise Clarify('Chưa có ca phù hợp với loại trải nghiệm bạn yêu cầu. Lịch cũ chưa thay đổi.')
    pool = named or activities
    for row in sorted(pool, key=lambda r: rank(r, ctx, busy[0].row if busy else None)):
        for start, end in sessions(row, when, ctx['people']):
            slot = Stop(row, day, start, end)
            if slot.fits(busy):
                stops.append(slot)
                counts = {}
                ordered = []
                for s in sorted(stops, key=lambda x: (x.day, x.start)):
                    counts[s.day] = counts.get(s.day, 0) + 1
                    ordered.append(replace(s, order=counts[s.day]))
                return ordered, f"Đã thêm trải nghiệm {row['name']} vào ngày {day}."
    raise Clarify(f'Ngày {day} ({when:%d/%m/%Y}) chưa có ca trải nghiệm công khai còn đủ chỗ khớp khung giờ. Lịch cũ chưa thay đổi.')
