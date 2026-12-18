"""Stateless intent resolution; only the trusted, project-owned model is cached."""
import re
from datetime import date
from functools import lru_cache
from pathlib import Path

import joblib

from . import slots, social
from .locations import apply_location, locate
from .text import fold, normalize

PLAN, BUDGET, EDIT = 'LAP_HANH_TRINH', 'LAP_THEO_NGAN_SACH', 'SUA_HANH_TRINH'
PLANNING = {PLAN, BUDGET, EDIT}


@lru_cache(maxsize=1)
def load_model():
    return joblib.load(Path(__file__).resolve().parents[2] / 'training' / 'intent_v2.joblib')


def asks_destination(text: str) -> bool:
    """Asking where to go by preference is destination discovery, not a trip edit."""
    asking_where = bool(re.search(
        r'\b(?:o dau|di dau|den dau|noi nao|cho nao|diem nao|dau dep|dau hop|goi y|tu van)\b', text))
    walk = bool(re.search(r'\b(?:dao pho|tan bo|di dao|di bo|pho di bo)\b', text))
    general_where = bool(re.search(
        r'\b(?:nen di dau|nen di du lich o dau|nen di du lich dau|di du lich o dau|di du lich dau|'
        r'di dau choi|di choi o dau|di dau thi hop|di dau phu hop|goi y diem den|tu van diem den)\b', text))
    return ((walk and asking_where) or general_where) and not re.search(
        r'\b(?:lap lich|len lich|lich trinh|hanh trinh|ke hoach|them diem|doi diem|bo diem|gan toi|gan day|gps|gio mo|gia ve|khong thich|khong muon|tranh)\b',
        text)


def _route(text, ctx, kind, has_money, has_dates, has_people, predicted):
    def has(pattern):
        return bool(re.search(rf'\b(?:{pattern})\b', text))

    if not text or has('thoi tiet|du bao mua|bong da|x[o] so|chung khoan|gia vang|tien ao|viet code|lap trinh|giai toan|bai tap|dau tu|ty gia|ti gia|bitcoin|tuyen dung|tim viec|hoc tieng|benh vien|kham benh|giam can|dien thoai gia|tu vi|ke chuyen cuoi|lam tho|viet tho|bau cu|tin tuc|lich thi dau|lich hoc|lich hop|mat khau wifi|ve so|cho vay|vay tien|chuyen khoan'):
        return 'UNKNOWN'
    if has('hanh trinh cua toi|hanh trinh hien tai|hanh trinh dang di|diem tiep theo|chuyen dang di|chuyen di hien tai|chuyen di cua toi') and not has('cach|huong dan|lam sao'):
        return 'TIM_DI_TICH'
    if ctx.get('hasPlan') and has('them|chen') and has('trai nghiem|workshop|lam gom|lam non|lam den long'):
        return EDIT
    if has('tai khoan|dang nhap|dang ky tai khoan|dang xuat|mat khau|yeu thich|dong gop|trang web|website|huong dan su dung|nhat ky|cong dong|dang bai|doi anh|luu hanh trinh|luu lich trinh|cach dat|huy don|thanh toan|quyen vi tri|bat gps|tro ly lam duoc|ban co the lam gi'):
        return 'HUONG_DAN_WEB'
    if has('nhiem vu|thu thach|huy hieu|diem thuong|tich diem|cong diem|doi diem lay|phan thuong|diem danh|bang xep hang|check ?in|quet ma qr') and not has('chup anh|cho check in|diem check in'):
        return 'HOI_NHIEM_VU'
    if asks_destination(text) and not has_money and not has_dates and not has_people:
        return 'TIM_DI_TICH'
    edit = has('bo diem|bo bot|bo qua|loai khoi|doi khach san|doi cho|doi diem|doi lich|doi ngay|thay diem|thay khach san|thay cho|xoa diem|xoa bua|bo bua|sua lich|chinh lai|sua lai|rut ngan|rut lich|giu nguyen|chuyen buoi|doi bua|tinh lai|sap xep lai|them diem|lich cu|lich vua|lich truoc|sua hanh trinh|chinh hanh trinh|hanh trinh cu|thay noi|doi buoi')
    if edit or (ctx.get('hasPlan') and has('bo|bot|xoa|thay|doi|sua|chuyen sang|chuyen qua|them vao|chen|loai|huy|cat bot|giam con|tang len|rut con|khong di|khong ghe|re hon|ngay thu|doi sang|dieu chinh')):
        return EDIT
    if has('gan toi|gan minh|quanh toi|quanh minh|quanh day|gan day|vi tri hien tai|vi tri cua|gps|ban kinh|cho toi dang|cho minh dang|cach day|tu day den|khoang cach tu'):
        return 'TIM_GAN_TOI'
    plan = has('lap lich|lap ke hoach|lap hanh trinh|lich trinh|len lich|xep lich|len ke hoach|chia lich|hanh trinh|tao lich|tao chuyen|lap chuyen|thiet ke lich|sap xep chuyen|lap tour|len tour|lo trinh') and not has('chua can|khong can')
    budget = has('ngan sach|tong chi|tong tien|du tru|du toan|tiet kiem nhat|chi phi chuyen')
    if not plan and has('gia ve|ve vao|ve bao nhieu|ve may|tien ve|mua ve|gio mo|gio dong|mo cua|dong cua|gio tham quan|gio hoat dong|khung gio|may gio|gia bao nhieu|bao nhieu tien|phi vao|mat phi|mien phi|thu phi|phi tham quan|co mo|bang gia|gia vao|gio giac|con mo|thoi gian tham quan|phi gui xe') and not budget:
        return 'HOI_GIO_GIA'
    if not plan and has('lich su (?:cua|hinh thanh)|nguon goc|y nghia|xay dung|xay nam|nam nao|nam bao nhieu|tu bao gio|the ky|the ki|truyen thuyet|su tich|thanh lap|ai xay|tho ai|khoi cong|trung tu|cong nhan|ghi danh|thuyet minh ve|tai lieu|tu lieu|ra doi|lich su ra sao|lich su the nao|ke ve|dinh do|khanh thanh'):
        return 'HOI_VAN_HOA'
    if not plan and not budget:
        if has('trai nghiem|workshop|lam gom|nan gom|lang nghe nao|lam den long|bieu dien|cheo thuyen|lop hoc|hoat dong gi|hoat dong nao|su kien|con suat') or kind == 'activity':
            return 'TIM_TRAI_NGHIEM'
        if has('khach san|nha nghi|luu tru|homestay|resort|cho o|cho nghi|phong nghi|thue phong|ngu lai|ngu qua dem|nghi dem|dat phong|con phong'):
            return 'TIM_LUU_TRU'
        if has('quan an|nha hang|cho an|an uong|mon ngon|dac san|an gi|an dau|an o dau|ca phe|cafe|quan ngon|an sang|an trua|an toi|bun bo|quan chay|am thuc|an vat'):
            return 'TIM_AN_UONG'
        if has('liet ke|danh sach|ke ten|di tich nao|di san nao|chua nao|di dau choi|diem tham quan nao|co gi hay'):
            return 'TIM_DI_TICH'
    prefs = has('thich|uu tien|tiet kiem|can bang|thoai mai|cao cap|binh dan|tien nghi')
    changes = has_money or has_dates or has_people or prefs or budget
    if ctx.get('hasPlan') and not has('lap moi|tao moi|chuyen moi') and (changes or (kind and has('thi sao|con|sang'))):
        return EDIT
    if budget or has_money:
        return BUDGET
    if plan or has_dates or has_people or (prefs and (kind or ctx.get('provinceId'))):
        return PLAN
    if ctx.get('pendingIntent') in PLANNING and kind:
        return ctx['pendingIntent']
    if kind and has('chuyen sang|doi sang|di thay|chuyen qua'):
        return PLAN
    if kind == 'place' and has('gioi thieu|tim hieu|lich su|kien truc|van hoa|thong tin|co gi dac biet'):
        return 'HOI_VAN_HOA'
    if has('di san|di tich|tham quan|diem den|bao tang|danh lam|danh thang|den chua|lang tam|di dau|den co|chua co|nha co|thap cham|lang co|thang canh|hoi quan'):
        return 'TIM_DI_TICH'
    if predicted != 'UNKNOWN':
        return predicted
    if kind in {'province', 'place', 'area'}:
        return 'TIM_DI_TICH'
    return 'UNKNOWN'


def _with_defaults(context, options, catalog):
    ctx = dict(context)
    for key in ('days', 'departure'):
        if not ctx.get(key) and options.get(key):
            ctx[key] = options[key]
    if not ctx.get('placeId') and not ctx.get('provinceId') and not ctx.get('area'):
        if options.get('placeId'):
            ctx['placeId'] = options['placeId']
            row = next((r for r in catalog if r['kind'] == 'place' and r['id'] == ctx['placeId']), None)
            if row:
                ctx['provinceId'] = row.get('provinceId')
        if not ctx.get('provinceId') and options.get('provinceId'):
            ctx['provinceId'] = options['provinceId']
    return ctx


def understand(question: str, context: dict, catalog: list[dict], today: str, options: dict) -> dict:
    text = normalize(question)
    raw = fold(question).strip()
    bundle = load_model()
    model = bundle['classifier']
    scores = model.predict_proba([text])[0]
    best = int(scores.argmax())
    predicted = str(model.classes_[best]) if scores[best] >= bundle['threshold'] else 'UNKNOWN'
    if social.classify(question):
        # Social messages are outside the twelve trained travel labels. Never
        # absorb form defaults or parse 'hôm nay' as a departure on these turns.
        return {'intent': 'UNKNOWN', 'confidence': 1 - float(scores[best]),
                'context': dict(context), 'clarify': None}
    text = social.strip_greeting(text)
    ctx = _with_defaults(context, options, catalog)
    location, kind, conflict = locate(text, catalog, ctx)
    amount, per_person, money_error = slots.money(raw)
    people, party_error = slots.party(text)
    days, days_error = slots.duration(text)
    departure, date_error = slots.departure(raw, date.fromisoformat(today))
    intent = _route(text, ctx, kind, amount is not None or money_error,
                    days is not None or departure or date_error or days_error,
                    people is not None or party_error, predicted)

    def result(state, clarify=None):
        # Score of the chosen class, not a fabricated confidence for rule overrides.
        confidence = 1 - float(scores[best]) if intent == 'UNKNOWN' else float(scores[list(model.classes_).index(intent)])
        return {'intent': intent, 'confidence': confidence, 'context': state, 'clarify': clarify}

    if re.search(r'\b(?:so sanh|khac nhau|khac gi|doi chieu)\b', text):
        intent = 'HOI_GIO_GIA' if re.search(r'\b(?:ve|gia|gio)\b', text) else 'HOI_VAN_HOA'
        return result(dict(context))
    if intent in {'UNKNOWN', 'HUONG_DAN_WEB', 'HOI_NHIEM_VU'}:
        return result(dict(context))
    if conflict:
        return result(dict(context), conflict)
    if intent == 'TIM_DI_TICH' and asks_destination(text):
        # The request-local search must not replace the current itinerary or its scope.
        return result(dict(context))
    removing = intent == EDIT and re.search(r'\b(?:bo|xoa|loai|bot|khong di|khong ghe|them|chen)\b', text)
    if not removing:
        apply_location(ctx, location, catalog)
    if intent not in PLANNING:
        if intent in {'TIM_TRAI_NGHIEM', 'TIM_AN_UONG', 'TIM_LUU_TRU', 'HOI_GIO_GIA'}:
            if people:
                ctx['people'] = people
                if ctx.get('perPerson') is not None:
                    ctx['budget'] = ctx['perPerson'] * people
            if departure:
                ctx['departure'] = departure
        return result(ctx)
    error = party_error or money_error or days_error or date_error
    if people is not None and not 1 <= people <= 100:
        error = 'Bạn cho biết số người đi (từ 1 đến 100) nhé?'
    if days is not None and not 1 <= days <= 14:
        error = 'Bạn muốn đi bao nhiêu ngày (từ 1 đến 14 ngày)?'
    if error:
        return result(dict(context), error)
    if intent == EDIT and not ctx.get('hasPlan'):
        return result(dict(context), 'Bạn chưa có lịch để sửa. Bạn muốn lập lịch đi đâu trước?')
    ctx.pop('pendingIntent', None)
    for key, value in [('people', people), ('days', days), ('departure', departure)]:
        if value is not None:
            ctx[key] = value
    if amount is not None:
        ctx['perPerson'] = amount if per_person else None
        ctx['budget'] = amount
    if ctx.get('perPerson') is not None:
        ctx['budget'] = ctx['perPerson'] * (ctx.get('people') or 1)
    if not removing:
        slots.preferences(text, ctx)
    if not (ctx.get('provinceId') or ctx.get('placeId') or ctx.get('area')) and intent != EDIT:
        ctx['pendingIntent'] = intent
        return result(ctx, 'Bạn muốn đi tỉnh/thành hoặc di sản nào?')
    return result(ctx)
