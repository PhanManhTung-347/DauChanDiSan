"""Stateless itinerary planner. The caller supplies merged context and a public snapshot."""

from datetime import date
import re

from .domain import (UNITS, Clarify, Stop, amount, category, clock, day_date, distance,
                     normalize, point_key, price)
from .edits import ACTION, HELP, STALE, add_activity, restore, revise
from .schedule import build, candidates, eligible

__all__ = ['plan']


def _money(value: int) -> str:
    return f'{value:,}'.replace(',', '.') + ' đ'


def _costs(stops: list[Stop], ctx: dict) -> dict:
    # A group subtotal is the known portion only. An absent quote is never a zero quote.
    totals = {group: None for group in UNITS}
    if not any(s.row['kind'] == 'activity' for s in stops):
        totals['activities'] = 0
    if ctx.get('days') == 1:
        totals['lodging'] = 0
    for s in stops:
        cost = amount(s.row, ctx['people'])
        if cost is not None:
            group = category(s.row)
            totals[group] = (totals[group] or 0) + cost
    # No transport fare source in this catalog. Even a fully priced itinerary is partial.
    return {**totals, 'transport': None, 'total': sum(v or 0 for v in totals.values()),
            'unknown': True, 'budget': ctx.get('budget')}


def _response(ctx: dict, stops: list[Stop], message: str, warnings: list[str]) -> dict:
    costs = _costs(stops, ctx)
    lines = [message]
    points = []
    if stops:
        ctx['hasPlan'] = True
        days, people = ctx['days'], ctx['people']
        location = ctx.get('area') or stops[0].row.get('province')
        lines.append((f'{location} · ' if location else '') + f'{days} ngày · {people} người · Giờ gợi ý')
        if not ctx.get('departure'):
            warnings.append('Chưa có ngày khởi hành, chưa thể xác minh giờ mở cửa theo ngày.')
        if any(s.row['kind'] != 'activity' and not s.row.get('hours') for s in stops):
            warnings.append('Một số điểm thiếu giờ mở cửa, cần xác nhận trước khi đi.')
        if any(s.row['kind'] == 'activity' for s in stops):
            warnings.append('Số chỗ trải nghiệm chỉ đúng tại thời điểm tra cứu, chưa giữ chỗ.')
        venues = [s.row['id'] for s in stops if category(s.row) == 'food']
        if len(set(venues)) < len(venues):
            warnings.append('Một số bữa lặp lại quán do ít lựa chọn phù hợp; cần xác nhận giờ phục vụ từng bữa.')
        if len(venues) < 3 * days:
            warnings.append('Chưa xếp đủ các bữa ăn; phần còn thiếu chưa tính vào chi phí.')
        if sum(category(s.row) == 'lodging' for s in stops) < days - 1:
            warnings.append('Chưa xếp đủ chỗ nghỉ có thông tin sức chứa cho các đêm.')
        if any(price(s.row) is None for s in stops):
            warnings.append('Điểm chưa có giá không phải miễn phí và chưa tính vào tổng.')
        if any(s.day < days and category(s.row) == 'lodging' for s in stops):
            warnings.append('Số phòng tính theo sức chứa; chưa xác nhận phòng trống.')
        km_known, km_missing = False, False
        for day in range(1, days + 1):
            when = day_date(ctx, day)
            lines.append(f'\nNgày {day}' + (f' · {when:%d/%m/%Y}' if when else ''))
            previous = None
            for s in stops:
                if s.day != day:
                    continue
                point = s.point(people)
                points.append(point)
                cost = amount(s.row, people)
                details = _money(cost) if cost is not None else 'Chưa có giá'
                km = distance(previous, s.row)
                if km is not None:
                    details += f' · ~{km:.1f} km'
                    km_known = True
                elif previous:
                    km_missing = True
                previous = s.row
                lines.append(f"{clock(s.start)} · {point['ghiChu']} · {details}")
            if not previous:
                lines.append('Chưa có điểm phù hợp.')
        if km_known:
            warnings.append('Khoảng cách đường chim bay giữa các điểm, không phải dữ liệu giao thông trực tiếp.')
        if km_missing:
            warnings.append('Thiếu tọa độ cho một số chặng; cần kiểm tra thời gian di chuyển.')
        lines.append(f"\nTạm tính các khoản đã có giá: {_money(costs['total'])}.")
        warnings.append('Chưa có giá di chuyển. Tổng chỉ gồm các khoản đã biết.')
        if costs['budget'] is not None:
            lines.append(f"Ngân sách nhóm: {_money(costs['budget'])}.")
            over = costs['total'] - costs['budget']
            if over > 0:
                warnings.append(f'Tạm tính đã vượt ngân sách {_money(over)}.')
            else:
                warnings.append('Chưa thể xác nhận đủ ngân sách khi còn khoản chưa rõ giá.')
    warnings = list(dict.fromkeys(warnings))
    if warnings:
        lines.append('\nLưu ý: ' + ' '.join(warnings))
    return {'answer': '\n'.join(lines), 'points': points, 'context': ctx,
            'warnings': warnings, 'costs': costs}


def _validate(ctx: dict, today: str) -> None:
    for field, maximum in [('days', 14), ('people', 100)]:
        if ctx.get(field) is None:
            ctx[field] = 1
        if type(ctx[field]) is not int or not 1 <= ctx[field] <= maximum:
            raise Clarify('Bạn cho biết số ngày (1–14) và số người (1–100) nhé?')
    if ctx.get('budget') is not None and (type(ctx['budget']) is not int or ctx['budget'] < 0):
        raise Clarify('Bạn cho biết ngân sách cả nhóm bằng số nguyên VND nhé?')
    try:
        departure = day_date(ctx, 1)
        day_date(ctx, ctx['days'])
        past = departure and departure < date.fromisoformat(today)
    except (TypeError, ValueError, OverflowError):
        raise Clarify('Ngày khởi hành không hợp lệ. Bạn muốn đi ngày nào?') from None
    if past:
        raise Clarify('Ngày khởi hành đã qua. Bạn muốn đi ngày nào sắp tới?')


def _operation(text: str, ctx: dict, rows: dict, catalog: list[dict], previous: list[dict]) -> str:
    """NLU owns the values. Distinguish point edits, repricing and explicit replans."""
    editing = ctx.get('intent') == 'SUA_HANH_TRINH'
    if not previous:
        if editing:
            raise Clarify('Chưa có lịch để sửa. Bạn muốn đi đâu và mấy ngày?')
        return 'build'
    if not editing and ctx.get('intent') in ('LAP_HANH_TRINH', 'LAP_THEO_NGAN_SACH'):
        return 'build'
    if re.search(r'\b(doi gio|doi vi tri|doi thu tu|them diem|doi ngay thu|doi buoi|doi cho hai|doi cho 2)\b', text):
        raise Clarify(HELP)
    if re.search(r'\b(them|chen)\b', text) and re.search(r'\b(trai nghiem|workshop|lam gom|lam non|lam den long)\b', text):
        return 'add_activity'
    target = re.search(r'\b(diem|khach san|homestay|bua|quan an|cho nghi|cho o|trai nghiem|di san|di tich)\b', text)
    action = ACTION.search(text)
    if action and (target or action[1] in ('bo', 'loai bo', 'xoa', 'loai')):
        return 'revise'
    if any(point_key(p) not in rows for p in previous):
        # Only an actual destination change may discard a scoped-out proposal.
        public = {f"{r['kind']}:{r['id']}" for r in catalog}
        if (all(point_key(p) in public for p in previous) and
                re.search(r'\b(sang|qua|doi|chuyen|thi sao|con|lap lai)\b', text)):
            return 'build'
        raise Clarify(STALE)
    if re.search(r'\b(lap lai|xep lai|lich moi|tiet kiem|tien nghi|thoai mai|cao cap|can bang|uu tien|thich|'
                 r'khoi hanh|xuat phat|ngay di|ngay mai|ngay kia|hom nay|cuoi tuan|trong ngay|'
                 r'\d+n\d+d|\d{4} \d{1,2} \d{1,2}|(?:ngay|sang) \d{1,2} (?:thang )?\d{1,2}|'
                 r'(?:\d+|mot|hai|ba|bon|nam|sau|bay|tam|chin|muoi) ngay)\b', text):
        return 'build'
    if re.search(r'\b(nguoi|thanh vien|nhom \d+|ngan sach|trieu|nghin|ngan|vnd|dong|tinh lai|tong chi phi|'
                 r'tong tien|\d+(?:k|tr\d*)|(?:mot|hai|ba|bon|nam|\d+) cu)\b', text):
        return 'restore'
    if action:
        return 'revise'
    if editing:
        raise Clarify(HELP)
    return 'build'


def plan(question: str, context: dict, catalog: list[dict], previous: list[dict], today: str) -> dict:
    """Return no points on clarification/failure so the gateway retains the prior proposal."""
    ctx = dict(context)
    warnings = []
    try:
        _validate(ctx, today)
        rows = candidates(ctx, catalog)
        allowed = eligible(rows, ctx)
        text = normalize(question)
        operation = _operation(text, ctx, rows, catalog, previous)
        if operation == 'revise':
            stops, message = revise(text, previous, rows, allowed, ctx, warnings)
        elif operation == 'add_activity':
            stops, message = add_activity(text, previous, rows, allowed, ctx, warnings)
        elif operation == 'restore':
            stops = restore(previous, rows, allowed, ctx, warnings, strict=False)
            message = 'Đã tính lại lịch theo thông tin mới.'
        else:
            stops = build(ctx, allowed, warnings) if allowed else []
            message = 'Lịch trình đề xuất'
        if not stops:
            raise Clarify('Chưa có điểm công khai phù hợp với ngày, khu vực và số người đã chọn.')
        return _response(ctx, stops, message, warnings)
    except Clarify as exc:
        return {**_response(dict(context), [], str(exc), []), 'costs': None}
