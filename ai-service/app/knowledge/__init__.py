"""Read-only answers over a single authorized request snapshot."""

import math
import re

from .details import details
from .help import website
from .search import asks_date, contains, extracts, has, match_faq, norm, scores

__all__ = ['match_faq', 'respond', 'recommend']


_FOOD = 'quan an|an uong|an gi|nha hang|an trua|an toi|an sang|mon an|cho an|an o dau|an dau|am thuc|quan ngon'
_STAY = 'luu tru|khach san|homestay|cho o|nghi dem|nha nghi|phong nghi|thue phong|dat phong|cho nghi|ngu lai'
_NEAR = 'gan toi|gan day|gan cho toi|quanh toi|gan minh|quanh day|gan vi tri|cach toi'
_COMPARE = 'so sanh|khac nhau|khac gi|re hon|dat hon|nen chon|hay hon'


def _reply(answer: str, rows=(), suggestions=(), status='OK') -> dict:
    keys = dict.fromkeys(f"{r['kind']}:{r['id']}" for r in rows)
    return {'answer': answer, 'keys': list(keys), 'suggestions': list(suggestions)[:3], 'status': status}


def _missing(answer: str, rows=(), suggestions=()) -> dict:
    return _reply(answer, rows, suggestions, 'THIEU_DU_LIEU')


def _label(row: dict) -> str:
    area = row.get('area')
    if not area or norm(area) == norm(row['name']):
        area = row.get('province')
    return row['name'] + (f' ({area})' if area and not contains(norm(row['name']), norm(area)) else '')


def _options(rows: list[dict], message: str) -> dict:
    choices = [_label(row) for row in rows[:3]]
    if choices:
        message += ' Ví dụ: ' + '; '.join(choices) + '.'
    return _reply(message, suggestions=choices, status='HOI_LAI')


def _mentions(q: str, rows: list[dict]) -> list[dict]:
    """Prefer a whole catalog name; keep all ties so duplicate names are clarified."""
    matches = []
    for row in rows:
        name = norm(row['name'])
        aliases = [name]
        if row['kind'] == 'place':
            province = norm(row.get('province'))
            short = name.removesuffix(' ' + province) if province else name
            aliases.extend([short, re.sub(r'^(?:pho co|lang gom|thanh dia|hoang thanh|di tich|khu di tich) ', '', short)])
        for alias in aliases:
            if alias and (alias == name or ' ' in alias) and contains(q, alias):
                matches.append((alias, row))
                break
    return [row for alias, row in matches if not any(alias != other and contains(other, alias) for other, _ in matches)]


def _geo(rows: list[dict], context: dict, places: list[dict]) -> list[dict]:
    pid, area = context.get('provinceId'), norm(context.get('area'))
    parents = {r['id']: r for r in places}
    result = []
    for row in rows:
        parent = parents.get(row.get('placeId'), {})
        province = row.get('provinceId') or parent.get('provinceId')
        if pid and province != pid:
            continue
        if area:
            region = norm(row.get('area') or parent.get('area'))
            name = norm(parent.get('name') or row['name'])
            if not any(contains(field, area) or contains(area, field) for field in (region, name)):
                continue
        result.append(row)
    return result


def _next(row: dict, intent: str) -> list[str]:
    name = row['name']
    area = row.get('area') or row.get('province')
    where = f' ở {area}' if area else ''
    if row['kind'] == 'service':
        other = 'Chỗ lưu trú' if row.get('type') == 'QUAN_AN' else 'Quán ăn'
        return [other + where, 'Gợi ý di sản' + where]
    if row['kind'] == 'activity':
        return ['Cách đặt chỗ trải nghiệm?', 'Quán ăn' + where]
    if row['kind'] in ('mission', 'challenge'):
        return ['Cách tham gia thử thách?', 'Xem bảng xếp hạng ở đâu?']
    return [f'Lịch sử {name}?' if intent == 'HOI_GIO_GIA' else f'Giờ mở cửa và giá vé {name}?',
            f'Trải nghiệm tại {name}?', f'Nhiệm vụ tại {name}?']


def _culture(q: str, place: dict, catalog: list[dict]) -> dict:
    sources = [r for r in catalog if r['kind'] == 'material' and r.get('placeId') == place['id']]
    evidence = extracts(q, place, sources)
    follow = _next(place, 'HOI_VAN_HOA')
    if not evidence:
        missing = 'mốc năm được hỏi' if asks_date(q) else 'chi tiết này'
        return _missing(f"Tư liệu về {place['name']} chưa đủ để xác định {missing}.", [place, *sources[:2]], follow)
    lines = [f"{place['name']}:"]
    for source, sentence in evidence:
        citation = source.get('source') or source['name']
        lines.append(f'“{sentence}” — {citation}')
    return _reply('\n'.join(lines), [place, *(row for row, _ in evidence)], follow)


def _personal(q: str, context: dict, catalog: list[dict], places: list[dict]) -> dict | None:
    favorite = has(q, 'yeu thich|da luu')
    unvisited = has(q, 'chua ghe|chua di|chua den|chua tham')
    visited = has(q, 'da ghe|da di|da den|da tham quan|tung ghe|tung den|da check in')
    trip = has(q, 'chuyen di cua toi|hanh trinh cua toi|chuyen dang di|dang thuc hien|hanh trinh hien tai|chuyen di hien tai|hanh trinh dang|chuyen di dang|dang di|diem tiep theo|diem ke tiep')
    if not (favorite or unvisited or visited or trip):
        return None
    if not context.get('personalized'):
        return _reply('Hãy bật cá nhân hóa nếu muốn dùng dữ liệu của bạn. Bạn vẫn có thể tìm di sản theo tên hoặc tỉnh.',
                      suggestions=['Khám phá di sản', 'Cách lưu hành trình?'], status='HOI_LAI')
    if trip:
        trips = [r for r in catalog if r['kind'] == 'trip'][:3]
        if not trips:
            return _missing('Chưa có dữ liệu chuyến đang thực hiện. Bạn có thể kiểm tra tại /hanh-trinh.', suggestions=['Cách lưu hành trình?'])
        lines = [r['name'] + (f": {r['description']}" if r.get('description') else '') for r in trips]
        return _reply('Chuyến đang thực hiện:\n' + '\n'.join(lines) + '\nXem chi tiết tại /hanh-trinh.', trips, ['Sổ tay ở đâu?', 'Check-in ở đâu?'])
    candidates = places
    if favorite and not (visited or unvisited):
        types = _service_types(q, '')
        candidates = [r for r in catalog if r['kind'] in ('place', 'activity', 'service')]
        if types:
            candidates = [r for r in candidates if r.get('type') in types]
        elif has(q, 'trai nghiem|hoat dong'):
            candidates = [r for r in candidates if r['kind'] == 'activity']
        elif has(q, 'di san|di tich|dia diem'):
            candidates = places
    rows = [r for r in _geo(candidates, context, places) if (not favorite or r.get('favorite'))
            and (not visited or r.get('visited')) and (not unvisited or r.get('visited') is False)][:5]
    if not rows:
        return _missing('Chưa có dữ liệu điểm phù hợp trong danh sách cá nhân của bạn.', suggestions=['Gợi ý di sản'])
    title = 'Điểm yêu thích' if favorite else 'Điểm chưa ghé' if unvisited else 'Điểm đã ghé'
    return _reply(title + ':\n' + '\n'.join(_label(r) for r in rows), rows, _next(rows[0], 'TIM_DI_TICH'))


def _service_types(q: str, intent: str) -> set[str]:
    types = set()
    if intent == 'TIM_AN_UONG' or has(q, _FOOD):
        types.add('QUAN_AN')
    if intent == 'TIM_LUU_TRU' or has(q, _STAY):
        if has(q, 'homestay') or not has(q, 'khach san'):
            types.add('HOMESTAY')
        if has(q, 'khach san') or not has(q, 'homestay'):
            types.add('KHACH_SAN')
    return types


def _rank(rows: list[dict], q: str, context: dict, near: bool) -> list[dict]:
    if near:
        return sorted(rows, key=lambda r: r['distanceKm'])
    if has(q, 're|tiet kiem|gia thap|binh dan'):
        return sorted(rows, key=lambda r: (r.get('price') is None, r.get('price') or 0))
    interests = context.get('interests') or []
    if isinstance(interests, list):
        interests = ' '.join(map(str, interests))
    query = norm(interests)
    if not query and not context.get('personalized'):
        return rows
    docs = [norm(f"{r['name']} {r.get('description') or ''} {r.get('content') or ''}") for r in rows] if query else []
    similarity = scores(query, docs) if query else [0] * len(rows)

    def priority(pair):
        row, score = pair
        if context.get('personalized'):
            return (bool(row.get('visited')), -score, not row.get('favorite'))
        return (False, -score, False)
    return [r for r, _ in sorted(zip(rows, similarity), key=priority)]


def _summarize(rows: list[dict], q: str, intent: str, context: dict, today: str, near: bool, compare: bool) -> dict:
    lines = []
    known = True
    for row in rows:
        label = _label(row)
        if near:
            label += f" · khoảng {row['distanceKm']:.2f} km".replace('.', ',')
        description = (row.get('description') or '').strip()
        if row['kind'] in ('mission', 'challenge'):
            info = description
        else:
            info, complete = details(row, q, context, today, compare)
            known &= complete
            if description and (compare or intent not in ('HOI_GIO_GIA', 'TIM_GAN_TOI')):
                info = f'{description} {info}'
        lines.append(f'• {label}: {info}' if info else f'• {label}')
    if compare:
        lines.insert(0, 'So sánh theo thông tin hiện có:')
        units = {r.get('type') if r['kind'] == 'service' else r['kind'] for r in rows}
        same_unit = len(units) == 1 or units <= {'KHACH_SAN', 'HOMESTAY'}
        if same_unit and all(r.get('price') is not None for r in rows):
            lowest = min(r['price'] for r in rows)
            names = [r['name'] for r in rows if r['price'] == lowest]
            if len(names) < len(rows):
                lines.append('Đơn giá thấp nhất trong nhóm: ' + ', '.join(names) + '.')
            else:
                lines.append('Các đơn giá bằng nhau.')
        elif has(q, 're hon|dat hon'):
            lines.append('Chưa đủ đơn giá cùng loại để kết luận nơi nào rẻ hơn.')
            known = False
    if near:
        lines.append('Khoảng cách đường chim bay, không phải quãng đường hoặc thời gian di chuyển thực tế.')
    if any(r['kind'] == 'activity' for r in rows):
        lines.append('Số chỗ chỉ phản ánh thời điểm tra cứu, chưa phải xác nhận đặt chỗ.')
    if any(r['kind'] in ('mission', 'challenge') for r in rows):
        lines.append('Mở /nhiem-vu để xem yêu cầu và tham gia.')
    if any(r.get('price') is not None for r in rows):
        lines.append('Giá tham khảo.')
    return _reply('\n'.join(lines), rows, _next(rows[0], intent), 'OK' if known else 'THIEU_DU_LIEU')


def respond(question: str, intent: str, context: dict, catalog: list[dict], today: str) -> dict:
    faq = match_faq(question, catalog)
    if faq:
        return _reply(faq['description'].strip(), [faq], ['Cách tìm di sản?', 'Cách lưu hành trình?'])
    q = norm(question)
    places = [r for r in catalog if r['kind'] == 'place']
    guidance = has(q, 'cach|lam sao|huong dan|the nao|o dau|lam gi|nhu nao')
    if not (guidance and intent in ('HUONG_DAN_WEB', 'HOI_NHIEM_VU')):
        personal = _personal(q, context, catalog, places)
        if personal:
            return personal
    if (intent == 'HUONG_DAN_WEB' or has(q, 'so tay|luu de xuat') or
            (intent == 'HOI_NHIEM_VU' and (guidance or has(q, 'bang xep hang|check in|checkin')
                                          and not has(q, 'nhiem vu|thu thach')))):
        answer, suggestions, status = website(q)
        return _reply(answer, suggestions=suggestions, status=status)
    near = intent == 'TIM_GAN_TOI' or has(q, _NEAR)
    compare = intent == 'SO_SANH' or has(q, _COMPARE)
    services = _service_types(q, intent)
    activities = intent == 'TIM_TRAI_NGHIEM' or has(q, 'trai nghiem|workshop')
    if intent == 'HOI_GIO_GIA' or compare or near:
        explicit = _mentions(q, [r for r in catalog if r['kind'] in ('service', 'activity')])
        services.update(r['type'] for r in explicit if r['kind'] == 'service')
        activities |= any(r['kind'] == 'activity' for r in explicit)
    named = _mentions(q, places)
    place_id = context.get('placeId')
    if not compare and len(named) > 1:
        scoped = _geo(named, context, places)
        if len(scoped) != 1:
            return _options(scoped or named, 'Bạn muốn hỏi về địa điểm nào? Vui lòng cho biết thêm khu vực.')
        named = scoped
    if not named and place_id and not near:
        named = [r for r in places if r['id'] == place_id]
        if not named:
            return _missing('Không có dữ liệu công khai cho di sản này.', suggestions=['Tìm di sản khác'])
    place = named[0] if named else None
    if intent == 'HOI_NHIEM_VU':
        rows = [r for r in catalog if r['kind'] in ('mission', 'challenge')]
        if place:
            rows = [r for r in rows if r.get('placeId') == place['id']]
        else:
            rows = _geo(rows, context, places)
        preferred = 'challenge' if has(q, 'thu thach') else 'mission'
        rows.sort(key=lambda r: r['kind'] != preferred)
        rows = _mentions(q, rows) or rows
        if not rows:
            return _missing('Chưa có dữ liệu nhiệm vụ phù hợp. Xem các thử thách tại /nhiem-vu.', suggestions=['Cách tham gia thử thách?'])
    elif services:
        rows = [r for r in catalog if r['kind'] == 'service' and r.get('type') in services]
        direct = _mentions(q, rows)
        scope = dict(context)
        if place:
            scope['provinceId'] = place.get('provinceId') or scope.get('provinceId')
            scope['area'] = scope.get('area') or place.get('area') or place['name']
        rows = direct or _geo(rows, scope, places)
    elif activities:
        rows = [r for r in catalog if r['kind'] == 'activity']
        if place:
            rows = [r for r in rows if r.get('placeId') == place['id']]
        else:
            rows = _geo(rows, context, places)
        rows = _mentions(q, rows) or rows
    elif intent in ('TIM_DI_TICH', 'HOI_GIO_GIA', 'HOI_VAN_HOA', 'TIM_GAN_TOI', 'SO_SANH') or compare:
        rows = named or _geo(places, context, places)
        if not compare and not near and intent in ('HOI_GIO_GIA', 'HOI_VAN_HOA'):
            if not place:
                return _options(rows, 'Bạn muốn tra cứu di sản nào?')
            if intent == 'HOI_VAN_HOA':
                return _culture(q, place, catalog)
    else:
        return _reply('Mình có thể tra cứu di sản, trải nghiệm, dịch vụ hoặc hướng dẫn sử dụng website. Bạn muốn tìm gì?',
                      suggestions=['Gợi ý di sản', 'Cách lưu hành trình?'], status='HOI_LAI')
    if compare and not services and not activities and len({norm(row['name']) for row in named}) < 2:
        return _options(_geo(places, context, places), 'Bạn muốn so sánh hai di sản nào?')
    if near:
        rows = [r for r in rows if isinstance(r.get('distanceKm'), (float, int)) and math.isfinite(r['distanceKm']) and r['distanceKm'] >= 0]
        if not rows:
            return _reply('Chưa có khoảng cách GPS cho các điểm phù hợp. Bạn có thể cho phép dùng vị trí hoặc nhập tên tỉnh, khu vực để tìm mà không cần GPS.',
                          suggestions=['Gợi ý di sản', 'Tìm quán ăn'], status='HOI_LAI')
    if not rows or (compare and len(rows) < 2):
        category = 'dịch vụ' if services else 'trải nghiệm' if intent == 'TIM_TRAI_NGHIEM' else 'di sản'
        return _missing(f'Chưa đủ dữ liệu {category} phù hợp' + (' để so sánh.' if compare else '.'),
                        suggestions=['Gợi ý di sản', 'Cách tìm di sản?'])
    ranked = _rank(rows, q, context, near)
    return _summarize(ranked[:4], q, intent, context, today, near, compare)


_THEME_TERMS = (
    (r'dao pho|di dao|tan bo|di bo|pho di bo|pho co', 'dao pho di bo pho co nha pho kien truc'),
    (r'lang nghe|thu cong|lam gom|nan gom|gom', 'lang nghe gom thu cong tao hinh'),
    (r'lich su|hoang thanh|cung dinh|khao co', 'lich su khao co cung dinh trung tam'),
    (r'tam linh|den chua|chua chien|di chua|yen tinh|yen binh|thu gian', 'chua doi song yen tinh'),
    (r'kien truc|nha co|thap|gach', 'kien truc thap gach nha pho cung dinh'),
)


def recommend(question: str, scope: dict, catalog: list[dict]) -> dict:
    """Suggest public heritage places matching a preference without creating a trip."""
    places = [r for r in catalog if r['kind'] == 'place']
    candidates = _geo(places, scope, places) if (scope.get('provinceId') or scope.get('area')) else places
    if not candidates:
        return _missing('Chưa có dữ liệu di sản phù hợp trong khu vực này.', suggestions=['Gợi ý di sản', 'Cách tìm di sản?'])
    q = norm(question)
    if scope.get('placeId'):
        candidates = [row for row in candidates if row['id'] == scope['placeId']]
    extra = ' '.join(terms for pattern, terms in _THEME_TERMS if has(q, pattern))
    interests = ' '.join(scope.get('interests') or [])
    query = norm(f'{q} {interests} {extra}')
    by_place: dict[int, list[dict]] = {}
    for row in catalog:
        if row['kind'] in ('activity', 'material') and row.get('placeId'):
            by_place.setdefault(row['placeId'], []).append(row)
    docs = []
    for place in candidates:
        linked = by_place.get(place['id'], [])
        parts = [place['name'], place.get('description') or '', place.get('content') or '']
        parts.extend(f"{r['name']} {r.get('description') or ''}" for r in linked)
        docs.append(norm(' '.join(parts)))
    ranked = sorted(zip(scores(query, docs), candidates, docs), key=lambda pair: -pair[0])
    walking = has(q, 'dao pho|tan bo|di dao|di bo|pho di bo')
    if walking:
        matched = [p for _, p, doc in ranked if has(doc, 'dao pho|di bo|di dao|tan bo|pho co|pho di bo')][:3]
    else:
        matched = [place for score, place, _ in ranked if score > 0.04][:3]
    if not candidates or (walking and not matched):
        return _missing('Chưa có mô tả phù hợp với yêu cầu này. Bạn muốn thử khu vực khác không?',
                        suggestions=['Gợi ý di sản', 'Cách tìm di sản?'])
    shown = matched or candidates[:3]
    lines = []
    sources = list(shown)
    if walking:
        lines.append('Nếu thích đi dạo phố, bạn có thể cân nhắc:')
    elif matched:
        lines.append('Dựa trên dữ liệu hiện có, mình gợi ý:')
    else:
        lines.append('Chưa có mô tả khớp trực tiếp với sở thích này trong dữ liệu hiện tại. Bạn có thể tham khảo:')
    for place in shown:
        desc = (place.get('description') or '').strip()
        acts = [r for r in by_place.get(place['id'], []) if r['kind'] == 'activity']
        act_scores = scores(query, [norm(f"{a['name']} {a.get('description') or ''}") for a in acts]) if acts else []
        best_act = acts[act_scores.index(max(act_scores))] if act_scores and max(act_scores) > 0.05 else None
        if best_act:
            sources.append(best_act)
        note = desc + (f" Có trải nghiệm liên quan: {best_act['name']}." if best_act else '')
        lines.append(f'• {_label(place)}' + (f': {note}' if note else ''))
    lines.append('Bạn muốn tìm hiểu chi tiết điểm nào hay lập lịch trình cụ thể?')
    top = shown[0]['name']
    suggestions = [f'Tìm hiểu {top}', f'Lập lịch {top} 2 ngày']
    if len(shown) >= 2:
        suggestions.append(f"So sánh {shown[0]['name']} và {shown[1]['name']}")
    return _reply('\n'.join(lines), sources, suggestions, 'OK' if matched else 'THIEU_DU_LIEU')
