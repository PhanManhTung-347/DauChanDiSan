"""Resolve names only against the current public catalog. No cross-request index."""
import re
from .text import normalize


def _short(name):
    return re.sub(r'^(?:tinh|thanh pho|tp|khu di tich(?: lich su)?|di tich(?: lich su)?|quan the di tich) ', '', name)


def _contains(text, phrase):
    return bool(phrase and f' {phrase} ' in f' {text} ')


def locate(text, catalog, ctx):
    """Return explicitly mentioned fields, recognized item kind and possible conflict."""
    provinces, areas, matches = {}, {}, []
    for item in catalog:
        kind = item['kind']
        if kind not in {'place', 'activity', 'service', 'province'}:
            continue
        pid = item['id'] if kind == 'province' else item.get('provinceId')
        province = item['name'] if kind == 'province' else item.get('province')
        if province and pid:
            provinces[_short(normalize(province))] = pid
        if kind == 'province':
            continue
        if item.get('area'):
            area = normalize(item['area'])
            areas[area, pid] = item['area']
        name = normalize(item.get('name') or '')
        aliases = [_short(name), name] + [normalize(s) for s in item.get('aliases') or []]
        if kind == 'place':
            # E.g. Đại Nội Huế, Phố cổ Hội An, Thánh địa Mỹ Sơn.
            suffix = _short(normalize(province or ''))
            if suffix and name.endswith(' ' + suffix):
                aliases.append(name[:-len(suffix)].strip())
            aliases.append(re.sub(r'^(?:pho co|thanh dia|lang co|quan the|kinh thanh|dai noi) ', '', name))
            if name.startswith('dai noi '):
                aliases.append('dai noi')
        hits = [s for s in aliases if len(s) >= 3 and _contains(text, s)]
        if hits:
            matches.append((max(hits, key=len), item))
    # Short aliases matching a province alone should not restrict the whole trip to one place.
    matches = [(n, r) for n, r in matches if n not in provinces]
    names = {n for n, _ in matches}
    matches = [(n, r) for n, r in matches if not any(n != longer and _contains(longer, n) for longer in names)]
    mentioned = {pid for name, pid in provinces.items() if _contains(text, name)}
    if len(mentioned) > 1:
        return {}, None, 'Bạn muốn ưu tiên tỉnh/thành nào cho lần này?'
    pid = next(iter(mentioned), None)
    places = [(n, r) for n, r in matches if r['kind'] == 'place']
    if pid and places:
        places = [(n, r) for n, r in places if r.get('provinceId') in {pid, None}]
        if not places:
            return {}, None, 'Tên di sản và tỉnh/thành chưa khớp. Bạn muốn đến nơi nào?'
    if len(places) > 1:
        labels = list(dict.fromkeys(r.get('province') or r['name'] for _, r in places))
        return {}, None, 'Có nhiều địa điểm phù hợp. Bạn muốn chọn nơi nào (' + ', '.join(labels[:4]) + ')?'
    if places:
        _, row = places[0]
        return {'placeId': row['id'], 'provinceId': row.get('provinceId') or pid, 'area': None}, 'place', None
    region = [(s, p, label) for (s, p), label in areas.items() if s not in provinces and _contains(text, s) and (not pid or pid == p)]
    if region:
        _, p, label = max(region, key=lambda a: len(a[0]))
        return {'area': label, 'provinceId': p or pid, 'placeId': None}, 'area', None
    if matches:
        row = matches[0][1]
        return {'provinceId': row.get('provinceId') or pid, 'area': row.get('area'), 'placeId': row.get('placeId')}, row['kind'], None
    if pid:
        return {'provinceId': pid, 'placeId': None, 'area': None}, 'province', None
    return {}, None, None


def apply_location(ctx, location, catalog):
    old = ctx.get('provinceId')
    province = location.get('provinceId')
    if old and province and province != old:
        local = {f"{r['kind']}:{r['id']}" for r in catalog if r.get('provinceId') == province}
        ctx['excluded'] = [key for key in ctx.get('excluded') or [] if key in local]
    ctx.update(location)
