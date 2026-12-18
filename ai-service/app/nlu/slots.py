"""Explicit scalar values only. Never infer a trip budget from a quoted ticket price."""
import re
from datetime import date, timedelta
from decimal import Decimal

NUMBERS = 'khong mot hai ba bon nam sau bay tam chin muoi'.split()
NUM = r'(?:\d{1,6}|mot|hai|ba|bon|nam|sau|bay|tam|chin|muoi)'
PEOPLE = re.compile(rf'\b({NUM})\s*(nguoi(?: lon)?|khach|ban|thanh vien|tre em|be|dua)\b')
DAYS = re.compile(rf'\b({NUM})\s*(?:ngay\b|hom\b|n(?=\s*\d+\s*d\b))')
CASH = re.compile(
    rf'(?<![\w.,])(?P<number>\d{{1,3}}(?:[., ]\d{{3}}){{1,3}}|\d{{1,10}}(?:[.,]\d{{1,3}})?|{NUM})'
    r'\s*(?P<hundreds>tram\s+)?(?P<unit>trieu|tr|cu|nghin|ngan|canh|k|vnd|dong|d|₫)'
    r'(?P<tail>\s*ruoi|\d{1,3}(?:k|nghin|ngan)?)?(?!\w)'
)
RAW_CASH = re.compile(r'(?<!\d)(?:\d{1,3}(?:[., ]\d{3}){1,3}|\d{5,10})(?!\d)')
PER = r'(?:moi|mot|1|tung)\s*(?:nguoi|khach|ban)|/\s*(?:nguoi|khach|ban|ng)|tren dau nguoi'


def quantity(value):
    return int(value) if value.isdigit() else NUMBERS.index(value)


def _cash_value(match):
    raw = match['number']
    if re.fullmatch(r'\d{1,3}(?:[., ]\d{3})+', raw):
        raw = re.sub('[., ]', '', raw)
    amount = Decimal(raw.replace(',', '.')) if raw[0].isdigit() else Decimal(quantity(raw))
    unit = match['unit']
    factor = 1_000_000 if unit in {'trieu', 'tr', 'cu'} else 1_000 if unit in {'nghin', 'ngan', 'canh', 'k'} else 1
    if match['hundreds']:
        amount *= 100
    tail = match['tail']
    if tail:
        amount += Decimal('0.5') if tail.strip() == 'ruoi' else Decimal('0.' + re.sub(r'\D', '', tail))
    return int(amount * factor)


def money(text):
    matches = [m for m in CASH.finditer(text) if m['unit'] != 'd' or m['number'].isdigit()]
    values = [(_cash_value(m), m.span()) for m in matches]
    for m in RAW_CASH.finditer(text):
        if not any(start <= m.start() < end for _, (start, end) in values):
            values.append((int(re.sub(r'\D', '', m[0])), m.span()))
    if not values:
        return None, False, None
    if (len(matches) == len(values) == 2 and matches[0]['unit'] in {'trieu', 'tr', 'cu'}
            and matches[1]['unit'] in {'k', 'nghin', 'ngan'} and not text[matches[0].end():matches[1].start()].strip()):
        values = [(values[0][0] + values[1][0], (matches[0].start(), matches[1].end()))]
    if len(values) > 1:
        return None, False, 'Bạn muốn dùng một mức ngân sách nào cho chuyến đi?'
    amount, (start, end) = values[0]
    by_person = re.search(rf'\b(?:{PER})\b(?:\s+(?:co|tam|chi|khoang|la|toi da|cam|duoc|du kien))*\s*[:=]?\s*$', text[:start])
    by_person = by_person or re.match(rf'\s*(?:dong|vnd|d)?\s*(?:cho\s+)?(?:{PER})\b', text[end:])
    return amount, bool(by_person), None


def party(text):
    matches = [m for m in PEOPLE.finditer(text)
               if not re.search(r'\b(?:thu|cho moi)\s+$', text[:m.start()])
               and not (m[1] in {'mot', '1'} and re.search(r'(?:trieu|nghin|ngan|dong|cu|\dk|\dtr)\s+$', text[:m.start()]))]
    if not matches:
        group = re.search(rf'\b(?:nhom|doan|nha minh|nha toi)\s+(?:co |gom )?({NUM})\b(?!\s*(?:ngay|trieu|cu|tr|dem))', text)
        return (quantity(group[1]) if group else None), None
    counts = [quantity(m[1]) for m in matches]
    if len(matches) > 1 and not any(m[2] in {'tre em', 'be'} for m in matches):
        if len(set(counts)) > 1:
            return None, 'Có tất cả bao nhiêu người cùng đi?'
        return counts[-1], None
    return sum(counts), None


def duration(text):
    values = [quantity(m[1]) for m in DAYS.finditer(text)
              if not re.search(r'\b(?:thu|diem|bua|ngay|thang|nam)\s+$', text[:m.start()])
              and not re.match(r'\s+(?:mai|kia|mot)\b', text[m.end():])]
    if len(set(values)) > 1:
        return None, 'Bạn muốn đi trong bao nhiêu ngày?'
    if values:
        return values[0], None
    return (1 if 'trong ngay' in text else None), None


def departure(text, today):
    iso = re.search(r'\b(\d{4})-(\d{1,2})-(\d{1,2})\b', text)
    pattern = r'(?<!\d-)(?<!\d/)\b(\d{1,2})(?:/|-|\s+thang\s+)(\d{1,2})(?:(?:/|-|\s+nam\s+)(\d{2,4}))?\b'
    local = re.search(pattern, text)
    if local and (iso or re.search(pattern, text[local.end():])):
        return None, 'Bạn muốn chọn ngày nào làm ngày khởi hành?'
    try:
        if iso:
            when = date(*map(int, iso.groups()))
        elif local:
            d, m, y = local.groups()
            year = int(y) if y else today.year + ((int(m), int(d)) < (today.month, today.day))
            when = date(year + 2000 if year < 100 else year, int(m), int(d))
        elif 'ngay kia' in text or 'ngay mot' in text:
            when = today + timedelta(days=2)
        elif re.search(r'\b(?:ngay mai|mai di|mai khoi hanh|mai xuat phat|sang mai|mai nhe)\b|^mai$', text):
            when = today + timedelta(days=1)
        elif 'hom nay' in text:
            when = today
        elif 'cuoi tuan' in text:
            when = today + timedelta(days=(5 - today.weekday()) % 7 + (7 if 'tuan sau' in text else 0))
        else:
            return None, None
    except ValueError:
        return None, 'Ngày khởi hành không hợp lệ. Bạn cho biết lại ngày/tháng/năm nhé?'
    if when < today:
        return None, 'Ngày khởi hành đã qua. Bạn muốn đi ngày nào sắp tới?'
    return when.isoformat(), None


INTERESTS = {
    'dạo phố': r'dao pho|di dao|tan bo|di bo|pho co|pho di bo',
    'lịch sử': r'lich su|chien tranh|cach mang', 'văn hóa': r'van hoa|le hoi',
    'kiến trúc': r'kien truc|nha co', 'ẩm thực': r'am thuc|dac san|an uong',
    'thiên nhiên': r'thien nhien|sinh thai|phong canh', 'tâm linh': r'tam linh|den chua|chua chien',
    'làng nghề': r'lang nghe|thu cong', 'chụp ảnh': r'chup anh|chup hinh|song ao',
    'bảo tàng': r'bao tang', 'trải nghiệm': r'trai nghiem|workshop',
}
MODES = {'economy': 'tiet kiem|gia re|re hon|binh dan', 'comfort': 'thoai mai|cao cap|sang trong|tien nghi',
         'balanced': 'can bang|vua phai|tam trung'}


def preferences(text, ctx):
    interests = list(ctx.get('interests') or [])
    for tag, pattern in INTERESTS.items():
        found = re.search(rf'\b(?:{pattern})\b', text)
        if not found:
            continue
        if re.search(r'(?:khong (?:thich|muon|di)|bo|tranh)\s*$', text[:found.start()]):
            interests = [t for t in interests if t != tag]
        elif tag not in interests:
            interests.append(tag)
    ctx['interests'] = interests
    for mode, pattern in MODES.items():
        if re.search(rf'\b(?:{pattern})\b', text):
            ctx['mode'] = mode
            break
