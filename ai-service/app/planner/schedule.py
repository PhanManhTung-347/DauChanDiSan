"""Greedy daily routing with fixed meal windows and optional dated sessions."""

from dataclasses import replace

from .domain import (IDS, MEALS, Clarify, Stop, amount, category, day_date, distance,
                     duration, key, normalize, sessions, transfer, windows)


def candidates(ctx: dict, catalog: list[dict]) -> dict[str, dict]:
    """Scope before ranking. Never widen a failed lookup to a different destination."""
    area = normalize(ctx.get('area'))
    province = ctx.get('provinceId')
    place = ctx.get('placeId')
    if place and not province:
        province = next((r.get('provinceId') for r in catalog
                         if r.get('kind') == 'place' and r['id'] == place), None)
    rows = {}
    for row in catalog:
        if row.get('kind') not in IDS or not row.get('name') or not row.get('id'):
            continue
        if province and row.get('provinceId') != province and not (
                row['kind'] == 'activity' and not row.get('provinceId')):
            continue
        if row['kind'] == 'place' and place and row['id'] != place:
            continue
        if area and row['kind'] != 'activity':
            # Some place records have only a name; services have a named service area.
            labels = [normalize(row.get('area')), normalize(row.get('province'))]
            if row['kind'] == 'place':
                labels.append(normalize(row['name']))
            if not any(f' {area} ' in f' {label} ' for label in labels):
                continue
        if row['kind'] == 'service' and row.get('type') not in ('KHACH_SAN', 'HOMESTAY', 'QUAN_AN'):
            continue
        if category(row) == 'lodging' and (row.get('capacity') or 0) <= 0:
            continue  # no safe way to infer the number of rooms
        rows[key(row)] = row
    if not province and len({r.get('provinceId') for r in rows.values() if r.get('provinceId')}) > 1:
        raise Clarify('Bạn muốn lập lịch cho tỉnh thành hoặc di sản nào?')
    if place and f'place:{place}' not in rows:
        raise Clarify('Chưa có di sản công khai phù hợp tại khu vực này. Bạn muốn đổi điểm đến không?')
    for k, row in list(rows.items()):
        if row['kind'] == 'activity':
            parent = rows.get(f"place:{row.get('placeId')}")
            if not parent:
                del rows[k]
            elif row.get('lat') is None or row.get('lng') is None:
                rows[k] = {**row, 'lat': parent.get('lat'), 'lng': parent.get('lng')}
    return rows


def eligible(rows: dict, ctx: dict) -> list[dict]:
    excluded = set(ctx.get('excluded') or [])
    result = []
    for k, row in rows.items():
        if k in excluded or (row['kind'] == 'activity' and f"place:{row['placeId']}" in excluded):
            continue
        if category(row) != 'lodging' and row.get('capacity') is not None and row['capacity'] < ctx['people']:
            continue
        result.append(row)
    return result


def rank(row: dict, ctx: dict, anchor: dict | None) -> tuple:
    cost = amount(row, ctx['people'])
    km = distance(anchor, row)
    matches = 0
    if ctx.get('interests'):
        text = normalize(f"{row['name']} {row.get('description') or ''}")
        matches = sum(normalize(i) in text for i in ctx['interests'] if i)
    mode = ctx.get('mode')
    economical = mode == 'economy'
    prefer_hotel = mode == 'comfort' or (mode != 'economy' and ctx.get('budget') is None)
    return (cost is None, cost if economical else 0, -matches,
            not row.get('favorite'), bool(row.get('visited')),
            prefer_hotel and row.get('type') == 'HOMESTAY',
            km if km is not None else float('inf'), cost, row['id'])


def at_time(row: dict, ctx: dict, day: int, start: int, order: int = 0) -> Stop | None:
    when = day_date(ctx, day)
    if row['kind'] == 'activity':
        for a, b in sessions(row, when, ctx['people']):
            if a == start:
                return Stop(row, day, a, b, order)
    else:
        end = start + duration(row)
        if any(a <= start and end <= b for a, b in windows(row, when)):
            return Stop(row, day, start, end, order)
    return None


def visit(place: dict, ctx: dict, day: int, busy: list[Stop]) -> Stop | None:
    length = duration(place)
    start = 510
    for a, b in sorted(windows(place, day_date(ctx, day))):
        start = max(start, a)
        for s in sorted(busy, key=lambda x: x.start):
            if start + length + transfer(place, s.row) <= s.start:
                break
            start = max(start, s.end + transfer(s.row, place))
        if start + length <= min(1140, b):
            return Stop(place, day, start, start + length)
    return None


def choose_service(choices: list[dict], ctx: dict, day: int, start: int,
                   anchor: dict | None, busy: list[Stop], seen: dict[int, int] | None = None) -> Stop | None:
    for row in sorted(choices, key=lambda r: (seen.get(r['id'], 0) if seen else 0, rank(r, ctx, anchor))):
        stop = at_time(row, ctx, day, start)
        if stop and stop.fits(busy):
            return stop
    return None


def build(ctx: dict, rows: list[dict], warnings: list[str]) -> list[Stop]:
    prior = len(warnings)
    places = [r for r in rows if r['kind'] == 'place']
    meals = [r for r in rows if category(r) == 'food']
    rooms = [r for r in rows if category(r) == 'lodging']
    activities = {}
    for r in rows:
        if r['kind'] == 'activity':
            activities.setdefault(r['placeId'], []).append(r)
    last = None
    stops = []
    optional = []
    meal_uses: dict[int, int] = {}
    people = ctx['people']
    budget = ctx.get('budget')
    for day in range(1, ctx['days'] + 1):
        busy = []
        when = day_date(ctx, day)
        # Prefer visits on days with a usable session. No slot or no date means no activity.
        available = {p['id']: [(r, a, b) for r in activities.get(p['id'], [])
                               for a, b in sessions(r, when, people)] for p in places}
        ordered = sorted(places, key=lambda p: (not available[p['id']], rank(p, ctx, last)))
        for place in ordered:
            stop = visit(place, ctx, day, [])
            if stop:
                busy.append(stop)
                places.remove(place)
                last = place
                break
        else:
            place = None
            warnings.append(f'Ngày {day}: chưa có di sản phù hợp với khung giờ và khu vực.')

        for start in MEALS:
            meal = choose_service(meals, ctx, day, start, last, busy, meal_uses)
            if meal:
                busy.append(meal)
                meal_uses[meal.row['id']] = meal_uses.get(meal.row['id'], 0) + 1
        if day < ctx['days']:
            room = choose_service(rooms, ctx, day, 1020, last, busy)
            if room:
                busy.append(room)
        stops.extend(busy)
        if not place or place['id'] not in activities:
            continue
        choices = sorted(available[place['id']], key=lambda x: (rank(x[0], ctx, place), x[1]))
        fitting = []
        for row, start, end in choices:
            slot = Stop(row, day, start, end)
            if slot.fits(busy):
                fitting.append(slot)
            else:
                # A morning session may require moving the visit, not the real session.
                fixed = [s for s in busy if s.row['kind'] != 'place']
                moved = visit(place, ctx, day, fixed + [slot])
                if moved and slot.fits(fixed):
                    fitting.append(slot)
        if fitting:
            optional.append((day, fitting))
        elif when:
            warnings.append(f'Ngày {day}: chưa có ca trải nghiệm phù hợp giờ và đủ chỗ cho nhóm.')
        else:
            warnings.append('Cần ngày khởi hành để đối chiếu ca trải nghiệm.')

    # Reserve all known tickets, meals and room nights before optional activities.
    subtotal = sum(amount(s.row, people) or 0 for s in stops)
    if budget is not None and subtotal > budget and ctx.get('mode') != 'economy':
        economical = []
        alternative = build({**ctx, 'mode': 'economy'}, rows, economical)
        if sum(amount(s.row, people) or 0 for s in alternative) < subtotal:
            warnings[prior:] = economical
            return alternative
    for day, choices in optional:
        for slot in choices:
            cost = amount(slot.row, people)
            if budget is not None and (cost is None or cost + subtotal > budget):
                continue
            busy = [s for s in stops if s.day == day]
            if not slot.fits(busy):
                old = next(s for s in busy if s.row['kind'] == 'place')
                moved = visit(old.row, ctx, day, [s for s in busy if s != old] + [slot])
                if not moved:
                    continue
                stops[stops.index(old)] = moved
            stops.append(slot)
            subtotal += cost or 0
            break
        else:
            warnings.append(f'Ngày {day}: chưa thêm trải nghiệm vì thiếu giá hoặc vượt ngân sách.')
    counts = {}
    result = []
    for s in sorted(stops, key=lambda s: (s.day, s.start)):
        counts[s.day] = counts.get(s.day, 0) + 1
        result.append(replace(s, order=counts[s.day]))
    return result
