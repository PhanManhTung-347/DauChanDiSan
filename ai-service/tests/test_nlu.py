"""Public fictional fixture, no server/database/network required."""
from copy import deepcopy
from concurrent.futures import ThreadPoolExecutor

import pytest

from app.nlu import load_model, understand

CAT = [
    {'kind': 'province', 'id': 1, 'name': 'Thành phố Huế'},
    {'kind': 'province', 'id': 2, 'name': 'Đà Nẵng'},
    {'kind': 'place', 'id': 11, 'name': 'Đại Nội Huế', 'provinceId': 1, 'province': 'Huế'},
    {'kind': 'place', 'id': 12, 'name': 'Chùa Thiên Mụ', 'provinceId': 1, 'province': 'Huế'},
    {'kind': 'place', 'id': 21, 'name': 'Phố cổ Hội An', 'provinceId': 2, 'province': 'Đà Nẵng'},
    {'kind': 'place', 'id': 22, 'name': 'Tháp Vầng Trăng', 'provinceId': 2, 'province': 'Đà Nẵng'},
    {'kind': 'service', 'id': 32, 'name': 'Nhà nghỉ A', 'area': 'Bờ Tây', 'provinceId': 2},
]
NOW = '2026-12-18'


def ask(text, ctx=None, opts=None, catalog=CAT):
    answer = understand(text, ctx or {}, catalog, NOW, opts or {})
    assert 0 <= answer['confidence'] <= 1
    return answer


def test_model():
    assert load_model() is load_model()
    assert len(load_model()['classifier'].classes_) == 12


@pytest.mark.parametrize(('text', 'intent'), [
    ('Tìm di sản tại Huế', 'TIM_DI_TICH'),
    ('Lên lịch Hội An 2N1Đ', 'LAP_HANH_TRINH'),
    ('Đi Huế, mỗi người hai củ', 'LAP_THEO_NGAN_SACH'),
    ('Xóa điểm thứ nhất', 'SUA_HANH_TRINH'),
    ('Tháp Vầng Trăng được xây dựng vào năm nào?', 'HOI_VAN_HOA'),
    ('gia ve dai noi', 'HOI_GIO_GIA'),
    ('Ở Hội An có trải nghiệm gì?', 'TIM_TRAI_NGHIEM'),
    ('Tìm quán ăn ở Đại Nội', 'TIM_AN_UONG'),
    ('Có khách sạn nào ở Bờ Tây?', 'TIM_LUU_TRU'),
    ('Chỗ nào gần tôi nhất', 'TIM_GAN_TOI'),
    ('Cách check-in GPS', 'HOI_NHIEM_VU'),
    ('Hướng dẫn đăng nhập', 'HUONG_DAN_WEB'),
    ('Dự báo thời tiết ở Huế ngày mai', 'UNKNOWN'),
    ('Đầu tư 5 triệu vào chứng khoán', 'UNKNOWN'),
    ('Xin chào', 'UNKNOWN'), ('qwyzx', 'UNKNOWN'),
])
def test_routing(text, intent):
    assert ask(text)['intent'] == intent


@pytest.mark.parametrize(('followup', 'expected'), [
    ('4 người thì sao?', {'people': 4}),
    ('Bốn người nhé', {'people': 4}),
    ('nhóm 5', {'people': 5}),
    ('2 người lớn và 1 trẻ em', {'people': 3}),
    ('Đi 1 ngày thôi', {'days': 1}),
    ('2N1D', {'days': 2}),
    ('Đổi thành bốn ngày', {'days': 4}),
    ('Đi trong ngày', {'days': 1}),
    ('Ngày mai khởi hành', {'departure': '2026-12-19'}),
    ('Xuất phát ngày kia', {'departure': '2026-12-20'}),
    ('Khởi hành ngày 22/12', {'departure': '2026-12-22'}),
    ('Khởi hành 02/01', {'departure': '2027-01-02'}),
    ('Đổi sang 2027-03-01', {'departure': '2027-03-01'}),
    ('Ngày 22 tháng 2 năm 2027', {'departure': '2027-02-22'}),
    ('Cuối tuần này', {'departure': '2026-12-19'}),
    ('Mỗi người 1 triệu', {'budget': 2_000_000, 'perPerson': 1_000_000}),
    ('1,5 triệu/người', {'budget': 3_000_000, 'perPerson': 1_500_000}),
    ('700k mỗi người', {'budget': 1_400_000, 'perPerson': 700_000}),
    ('Một triệu rưỡi mỗi người', {'budget': 3_000_000, 'perPerson': 1_500_000}),
    ('hai triệu một người', {'budget': 4_000_000, 'perPerson': 2_000_000}),
    ('Tổng cộng 6.000.000 đồng', {'budget': 6_000_000}),
    ('Tổng 5,500,000 VND', {'budget': 5_500_000}),
    ('2tr5', {'budget': 2_500_000}),
    ('1 triệu 500 nghìn', {'budget': 1_500_000}),
    ('Bốn củ cho cả nhóm', {'budget': 4_000_000}),
    ('Tám trăm ngàn', {'budget': 800_000}),
    ('Muốn tiết kiệm hơn', {'mode': 'economy'}),
    ('Ưu tiên tiện nghi', {'mode': 'comfort'}),
    ('Chuyển sang cân bằng', {'mode': 'balanced'}),
    ('Đổi khách sạn rẻ hơn', {'mode': 'economy'}),
    ('Bỏ điểm thứ hai ngày 2', {}), ('Bỏ điểm đó', {}),
    ('Tính lại tổng chi phí', {}), ('Bỏ Chùa Thiên Mụ', {}),
    ('Thích lịch sử và kiến trúc', {'interests': ['lịch sử', 'kiến trúc']}),
])
def test_turns(followup, expected):
    first = ask('Đi Huế 3 ngày, 2 người, tổng 5 triệu', {'custom': {'other': 1}})
    assert first['intent'] == 'LAP_THEO_NGAN_SACH' and not first['clarify']
    ctx = {**first['context'], 'excluded': ['place:11'], 'hasPlan': True}
    assert (ctx['days'], ctx['people'], ctx['provinceId'], ctx['budget']) == (3, 2, 1, 5_000_000)
    before = deepcopy(ctx)
    second = ask(followup, ctx, {'days': 1, 'provinceId': 2})
    assert not second['clarify'] and second['intent'] == 'SUA_HANH_TRINH'
    assert ctx == before
    assert second['context'] == {**before, **expected}


def test_recompute_and_reset_budget():
    ctx = ask('Lập lịch Huế cho hai người, mỗi người 1,2 triệu')['context']
    ctx['hasPlan'] = True
    ctx = ask('5 nguoi thi sao', ctx)['context']
    assert (ctx['budget'], ctx['perPerson']) == (6_000_000, 1_200_000)
    ctx = ask('Tổng 8 triệu thôi', ctx)['context']
    ctx = ask('4 người', ctx)['context']
    assert ctx['budget'] == 8_000_000 and ctx['perPerson'] is None


def test_form_and_region_change():
    opts = {'days': 3, 'departure': '2026-12-28', 'placeId': 11}
    ctx = ask('Lập lịch ngày mai cho 2 ngày', opts=opts)['context']
    assert (ctx['days'], ctx['departure'], ctx['placeId'], ctx['provinceId']) == (2, '2026-12-19', 11, 1)
    ctx['excluded'] = ['place:11', 'place:22']
    ctx = ask('Chuyển sang Hội An', ctx, opts)['context']
    assert (ctx['placeId'], ctx['provinceId'], ctx['excluded']) == (21, 2, ['place:22'])
    ctx = ask('Di sản ở Đà Nẵng', ctx, opts)['context']
    assert ctx['placeId'] is None and ctx['provinceId'] == 2


def test_names_dynamic_disambiguation():
    new = {'id': 13, 'name': 'Tháp Vầng Trăng', 'kind': 'place', 'provinceId': 1, 'province': 'Huế'}
    cat = CAT + [new]
    assert ask('gio mo cua thap vang trang', catalog=cat)['clarify']
    assert ask('gio mo cua thap vang trang Hue', catalog=cat)['context']['placeId'] == 13
    assert ask('gio mo cua thap vang trang')['context']['placeId'] == 22
    assert ask('chi phí vào Đại Nội')['context']['placeId'] == 11
    assert ask('Tìm chỗ nghỉ ở Bờ Tây')['context']['area'] == 'Bờ Tây'


def test_followup_pending_destination():
    first = ask('Lập lịch cho 4 người, 3 ngày')
    assert first['clarify']
    second = ask('Huế', first['context'])
    assert second['intent'] == 'LAP_HANH_TRINH' and not second['clarify']
    assert second['context']['people'] == 4 and second['context']['days'] == 3


@pytest.mark.parametrize('question', ['0 người', 'Đi 0 ngày', 'Xuất phát 31/2/2027', '2 người hay 4 người',
                                      '3 triệu hay 4 triệu', 'Huế hay Đà Nẵng', 'Đi 2 ngày hay 5 ngày'])
def test_conflicts_do_not_mutate(question):
    prior = {'hasPlan': True, 'provinceId': 1, 'days': 3, 'people': 2}
    answer = ask(question, prior)
    assert answer['clarify'] and answer['context'] == prior


def test_isolation():
    with ThreadPoolExecutor(4) as executor:
        results = list(executor.map(ask, ['Đi Huế 3 ngày 2 người', 'Đà Nẵng một ngày', 'xin chào'] * 5))
    for a, b, c in zip(results[::3], results[1::3], results[2::3]):
        assert a['context']['people'] == 2
        assert b['context']['provinceId'] == 2 and not b['context'].get('people')
        assert c['context'] == {}
