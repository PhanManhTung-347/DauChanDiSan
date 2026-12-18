"""No database, model, clock or HTTP dependencies."""
from copy import deepcopy
import json

import pytest

from app.planner import plan

TODAY = '2026-12-18'
MONDAY = '2026-12-21'
CTX = dict(people=2, days=3, departure=MONDAY, provinceId=7, budget=5_000_000,
           excluded=[], mode='balanced', intent='LAP_THEO_NGAN_SACH')
SLOT = dict(date=MONDAY, start='14:25', end='15:10', remaining=4)


def row(kind, id, name, price, **extra):
    return dict(kind=kind, id=id, name=name, price=price, provinceId=7, province='Huế',
                area='Đại Nội Huế', lat=16.46, lng=107.57) | extra


@pytest.fixture
def catalog():
    return [row('place', 1, 'Đại Nội', 100_000, hours=[dict(day=1, open='09:00', close='11:30')]),
            row('place', 2, 'Lăng vua', 50_000),
            row('place', 3, 'Chùa Thiên Mụ', 0),
            row('service', 1, 'Bếp Huế', 40_000, type='QUAN_AN'),
            row('service', 2, 'Nhà trọ', 300_000, type='HOMESTAY', capacity=2),
            row('service', 3, 'Khách sạn Hoàng Gia', 450_000, type='KHACH_SAN', capacity=3),
            row('activity', 1, 'Làm nón', 60_000, placeId=1, slots=[dict(SLOT)]),
            row('activity', 2, 'Làm gốm', 0, placeId=19, slots=[dict(SLOT)]),
            row('place', 19, 'Ngoài tỉnh', 0, provinceId=42, province='Đà Nẵng', area='Hội An')]


def initial(catalog, **changes):
    return plan('Đi Huế', CTX | changes, catalog, [], TODAY)


def edit(result, catalog, question, **changes):
    ctx = result['context'] | {'intent': 'SUA_HANH_TRINH'} | changes
    return plan(question, ctx, catalog, result['points'], TODAY)


def select(result, **criteria):
    return [p for p in result['points'] if all(p[k] == v for k, v in criteria.items())]


def test_contract_and_group_prices(catalog):
    snapshot = deepcopy(catalog)
    result = initial(catalog, people=4, mode='comfort')
    assert catalog == snapshot
    assert set(result) == {'points', 'context', 'answer', 'warnings', 'costs'}
    assert json.loads(json.dumps(result)) == result
    assert result['costs'] == dict(tickets=600_000, activities=240_000, food=1_440_000,
                                   lodging=1_800_000, transport=None, total=4_080_000,
                                   unknown=True, budget=5_000_000)
    assert len(select(result, donViTinhGia='NGUOI_BUA')) == 9
    assert len(select(result, soLuongTinhGia=2, donViTinhGia='PHONG_DEM')) == 2
    assert len(select(result, soLuongTinhGia=4, donViTinhGia='NGUOI_LUOT')) == 4
    assert select(result, traiNghiemId=1)[0]['gio'] == '14:25:00'
    assert not select(result, diSanId=19) and not select(result, traiNghiemId=2)
    assert 'chưa giữ chỗ' in result['answer']
    for p in result['points']:
        assert len(p['gio']) == 8
        assert set(p) == {'diSanId', 'dichVuId', 'traiNghiemId', 'gio', 'ngay', 'thuTu',
                          'ghiChu', 'soLuongTinhGia', 'donViTinhGia', 'donGiaVnd'}
        for kind, field in [('service', 'dichVuId'), ('activity', 'traiNghiemId'), ('place', 'diSanId')]:
            if p[field]:
                assert next(r for r in catalog if r['kind'] == kind and r['id'] == p[field])['name'] in p['ghiChu']
        assert sum(bool(p[field]) for field in ['diSanId', 'traiNghiemId', 'dichVuId']) == 1
    for day in range(1, 4):
        points = select(result, ngay=day)
        assert [p['gio'] for p in points] == sorted(set(p['gio'] for p in points))
        assert [p['thuTu'] for p in points] == list(range(1, len(points)+1))


def test_quantity_followups_use_merged_budget(catalog):
    first = initial(catalog)
    snapshot = deepcopy(first)
    second = edit(first, catalog, '4 người thì sao?', people=4)
    assert first == snapshot
    assert second['costs']['budget'] == 5_000_000
    assert second['context']['days'] == 3 and second['context']['provinceId'] == 7
    for field in ('food', 'tickets', 'lodging', 'activities'):
        assert second['costs'][field] == 2 * first['costs'][field]
    third = edit(second, catalog, 'Mỗi người 1 triệu', perPerson=1_000_000, budget=4_000_000)
    assert third['costs']['budget'] == 4_000_000
    fourth = edit(third, catalog, '5 nguoi thi sao?', people=5, budget=5_000_000)
    assert fourth['context']['perPerson'] == 1_000_000
    assert fourth['costs']['budget'] == 5_000_000
    assert not select(fourth, traiNghiemId=1)  # remaining 4
    assert 'sức chứa' in fourth['answer']


def test_remove_by_order_then_cheaper_lodging_and_recalculate(catalog):
    first = initial(catalog, budget=None, mode='comfort')
    old = select(first, ngay=2)[1]
    second = edit(first, catalog, 'Bỏ điểm thứ hai ngày 2')
    assert second['points'] == [p for p in first['points'] if p != old]
    assert f"place:{old['diSanId']}" in second['context']['excluded']
    third = edit(second, catalog, 'Đổi khách sạn rẻ hơn', mode='economy')
    assert len(third['points']) == len(second['points'])
    assert third['costs']['lodging'] < second['costs']['lodging']
    assert not select(third, diSanId=old['diSanId'])
    fourth = edit(third, catalog, 'Tính lại tổng chi phí')
    assert fourth['points'] == third['points']
    assert not select(initial(catalog, excluded=third['context']['excluded']), diSanId=old['diSanId'])


def test_demo_smoke_preserve_unaffected_order(catalog):
    first = initial(catalog)
    second = edit(first, catalog, 'Giữ ngày đầu, bỏ bữa trưa ngày 2.')
    assert second['points'] == [p for p in first['points'] if (p['ngay'], p['gio']) != (2, '12:00:00')]
    third = edit(second, catalog, 'Đổi khách sạn ngày 1.')
    assert len(third['points']) == len(second['points'])
    assert select(third, ngay=1, donViTinhGia='PHONG_DEM') != select(second, ngay=1, donViTinhGia='PHONG_DEM')
    assert select(third, ngay=2) == select(second, ngay=2)
    assert select(third, ngay=3) == select(second, ngay=3)


@pytest.mark.parametrize('text', ['Bỏ điểm đó', 'Dời điểm thứ hai sang chiều', 'Bỏ bữa tối',
                                  'Đổi khách sạn ngày 3', 'Đổi điểm thứ 99 ngày 1', 'Sửa gì cũng được',
                                  'Bỏ bữa tối ngày 2 và đổi khách sạn', 'Đừng bỏ bữa trưa ngày 2'])
def test_clarification_is_not_a_new_proposal(catalog, text):
    first = initial(catalog)
    result = edit(first, catalog, text)
    assert not result['points'] and result['answer'] and result['context']['hasPlan']
    assert not result['context']['excluded']


def test_no_cheaper_room_or_restaurant(catalog):
    first = initial(catalog, mode='economy')
    result = edit(first, catalog, 'Đổi khách sạn rẻ hơn')
    assert not result['points'] and 'Chưa có chỗ nghỉ' in result['answer']
    result = edit(first, catalog, 'Đổi bữa trưa ngày 1')
    assert not result['points'] and 'Chưa có quán ăn' in result['answer']


def test_no_stale_snapshot_or_private_names(catalog):
    first = initial(catalog)
    catalog[3]['price'] = 65_000
    first['points'][0].update(ghiChu='Không được dùng', donGiaVnd=123)
    result = edit(first, catalog, 'Tính lại tổng chi phí')
    assert result['costs']['food'] == 9 * 65_000 * 2
    assert 'Không được dùng' not in str(result)
    result = edit(first, catalog[1:], 'Bỏ bữa trưa ngày 1')
    assert not result['points'] and 'Đại Nội' not in result['answer']
    catalog[0]['hours'][0]['close'] = '09:30'
    assert not edit(first, catalog, 'Đổi khách sạn ngày 1')['points']


@pytest.mark.parametrize('slot', [dict(remaining=1), dict(remaining=None), dict(date='2026-12-20'),
                                  dict(end='14:10'), dict(start='12:00', end='12:45'), dict(start='invalid')])
def test_only_real_available_sessions(catalog, slot):
    catalog[6]['slots'][0].update(slot)
    result = initial(catalog)
    assert result['points'] and not select(result, traiNghiemId=1)


def test_no_undated_sessions_or_past_dates(catalog):
    result = initial(catalog, departure=None)
    assert not select(result, traiNghiemId=1)
    assert 'ngày khởi hành' in result['answer'] and 'giờ mở cửa' in result['answer']
    for value in ('2026-12-01', '2026-13-01', '9999-12-31'):
        assert not initial(catalog, departure=value)['points']


def test_open_windows_and_session_rescheduling(catalog):
    catalog[0]['hours'].append(dict(day=1, open='13:00', close='16:00'))
    catalog[6]['slots'][0].update(start='09:00', end='11:00')
    result = initial(catalog)
    assert select(result, traiNghiemId=1)[0]['gio'] == '09:00:00'
    assert select(result, diSanId=1)[0]['gio'] == '13:00:00'
    catalog[0].update(duration=181)
    assert not select(initial(catalog), diSanId=1)


def test_zero_unknown_and_missing_capacity(catalog):
    catalog[0]['price'] = None
    catalog[3]['price'] = None
    catalog[4]['capacity'] = catalog[5]['capacity'] = None
    result = initial(catalog)
    assert result['costs']['food'] is None and result['costs']['lodging'] is None
    assert result['costs']['tickets'] == 100_000 and result['costs']['unknown']
    assert 'miễn phí' in result['answer'] and 'sức chứa' in result['answer']
    for p in select(result, donGiaVnd=None):
        assert p['soLuongTinhGia'] is None and p['donViTinhGia'] is None
    assert select(result, diSanId=3, donGiaVnd=0, soLuongTinhGia=2)
    assert not select(result, donViTinhGia='PHONG_DEM')


def test_budget_reserves_later_meals_and_nights(catalog):
    result = initial(catalog, mode='economy', budget=1_620_000)
    assert result['costs']['total'] == 1_620_000
    assert not select(result, traiNghiemId=1)
    assert 'Chưa thể xác nhận đủ ngân sách' in result['answer']
    result = initial(catalog, budget=1_600_000)
    assert 'vượt ngân sách 20.000 đ' in result['answer']
    catalog[6]['price'] = None
    assert not select(initial(catalog), traiNghiemId=1)
    assert select(initial(catalog, budget=None), traiNghiemId=1, donGiaVnd=None)


def test_distance_exclusions_and_scope(catalog):
    catalog[1]['lat'] += 0.2
    catalog[2]['lat'] += 0.01
    result = initial(catalog, days=2)
    assert select(result, ngay=2, diSanId=3)
    assert 'đường chim bay' in result['answer']
    result = initial(catalog, excluded=['place:1', 'service:1', 'service:2'])
    assert not select(result, diSanId=1) and not select(result, traiNghiemId=1)
    assert not select(result, dichVuId=1) and not select(result, dichVuId=2)
    assert not initial(catalog, area='Hội An')['points']
    assert not initial(catalog, provinceId=42, placeId=1)['points']
    assert not initial(catalog, provinceId=None)['points']
    assert not initial([])['points']


def test_followup_modes_dates_and_destination_switch(catalog):
    first = initial(catalog, mode='comfort')
    assert edit(first, catalog, 'Bỏ Chùa Thiên Mụ')['points']
    assert not edit(first, catalog, 'Bỏ bữa trưa ngày 2 và ăn sáng ngày 1')['points']
    assert not edit(first, catalog, 'Thay Đại Nội bằng Chùa Thiên Mụ')['points']
    assert edit(first, catalog, 'Bỏ bữa trưa ngày 1 trong lịch vừa rồi')['points']
    for question, changes in [
        ('Muốn tiết kiệm hơn', dict(mode='economy')),
        ('2N1D', dict(days=2)),
        ('Đổi thành bốn ngày', dict(days=4)),
        ('Khởi hành ngày 22/12', dict(departure='2026-12-22')),
        ('Chuyển sang 42', dict(provinceId=42, placeId=None, area=None)),
        ('Thích chùa', dict(interests=['chùa'])),
    ]:
        result = edit(first, catalog, question, **changes)
        assert result['points'], question
    assert edit(first, catalog, 'Đổi sang 22/12', departure='2026-12-22')['points']
    assert edit(first, catalog, 'Đổi sang 2026-12-22', departure='2026-12-22')['points']
    assert edit(first, catalog, 'Bốn củ cho cả nhóm', budget=4_000_000)['costs']['budget'] == 4_000_000
    assert edit(first, catalog, '2tr5', budget=2_500_000)['costs']['budget'] == 2_500_000
    assert edit(first, catalog, 'nhóm 3', people=3)['context']['people'] == 3
