from copy import deepcopy

import pytest

from app.knowledge import match_faq, respond


TODAY = '2026-12-18'  # Friday
PALACE = dict(kind='place', id=1, name='Đại Nội Huế', provinceId=8, province='Huế', area='Đại Nội Huế',
              price=200_000, duration=90, hours=[dict(day=5, open='08:00', close='17:00')],
              description='Tìm hiểu kiến trúc cung đình.',
              content='Huế trở thành kinh đô năm **1802**. UNESCO ghi danh quần thể năm **1993**.',
              favorite=True, visited=False)
TEMPLE = dict(kind='place', id=2, name='Chùa Thiên Mụ', provinceId=8, province='Huế', price=0,
              hours=[], visited=True, favorite=False)
MATERIAL = dict(kind='material', id=4, placeId=1, name='Tư liệu về Đại Nội', source='Kho tư liệu',
                content='Ngọ Môn là cửa chính phía nam Hoàng thành. Sông Hương chảy qua Huế.')
FOOD = dict(kind='service', id=1, type='QUAN_AN', name='Bếp Cố Đô', provinceId=8, area='Đại Nội Huế', price=80_000)
STAY = dict(kind='service', id=2, type='HOMESTAY', name='Homestay Vườn', provinceId=8, area='Đại Nội Huế', price=500_000, capacity=2)
ACTIVITY = dict(kind='activity', id=7, name='Vẽ tranh', placeId=1, price=40_000, duration=30,
                slots=[dict(date='2026-12-17', start='11:00', end='12:00', remaining=7),
                       dict(date=TODAY, start='14:00', end='14:30', remaining=0),
                       dict(date='2026-12-19', start='09:00', end='09:30', remaining=2)])
CATALOG = [PALACE, TEMPLE, MATERIAL, FOOD, STAY, ACTIVITY]


def ask(question, intent='HOI_VAN_HOA', rows=CATALOG, **context):
    result = respond(question, intent, context, rows, TODAY)
    assert result['status'] in ('OK', 'HOI_LAI', 'THIEU_DU_LIEU')
    assert result['answer'] and result['suggestions']
    assert set(result['keys']) <= {f"{r['kind']}:{r['id']}" for r in rows}
    return result


@pytest.mark.parametrize('q', ['Dai Noi xay nam nao?', 'Đại Nội Huế được xây dựng năm bao nhiêu?', 'Năm xây dựng Đại Nội?', 'Đại Nội khởi công khi nào?'])
def test_unrelated_years_not_substituted(q):
    result = ask(q)
    assert result['status'] == 'THIEU_DU_LIEU'
    assert 'place:1' in result['keys']
    assert '1993' not in result['answer'] and '1802' not in result['answer']


def test_dates_event_and_source_scope():
    assert '1993' in ask('UNESCO ghi danh Đại Nội Huế năm nào?')['answer']
    extra = dict(MATERIAL, content='Công trình được xây dựng năm 1234.')
    assert '1234' in ask('Xây năm nào?', rows=[PALACE, extra], placeId=1)['answer']
    assert '1234' not in ask('Xây năm nào?', rows=[TEMPLE, extra], placeId=2)['answer']
    extra['content'] = 'Công trình được xây dựng từ lâu và được trùng tu năm 1999.'
    assert '1999' not in ask('Xây năm nào?', rows=[PALACE, extra], placeId=1)['answer']


def test_ranked_material_and_no_cache_between_requests():
    q = 'Cửa chính phía nam Hoàng thành tên gì?'
    result = ask(q, placeId=1)
    assert 'Ngọ Môn' in result['answer'] and 'Kho tư liệu' in result['answer']
    assert result['keys'] == ['place:1', 'material:4']
    hidden = ask(q, rows=[PALACE], placeId=1)
    assert hidden['status'] == 'THIEU_DU_LIEU' and 'Ngọ Môn' not in str(hidden)
    assert ask(q, rows=[MATERIAL], placeId=1)['keys'] == []


def test_ambiguous_place_and_comparison():
    other = dict(PALACE, id=3, name=TEMPLE['name'], area=None, provinceId=9, province='Hà Nội')
    assert ask('Chùa Thiên Mụ', rows=[TEMPLE, other])['status'] == 'HOI_LAI'
    result = ask('So sánh giá vé Đại Nội với Chùa Thiên Mụ', 'HOI_GIO_GIA')
    assert set(result['keys']) == {'place:1', 'place:2'}
    assert '200.000 đ' in result['answer'] and 'miễn phí' in result['answer']
    assert ask('So sánh Đại Nội với đâu?', 'TIM_DI_TICH')['status'] == 'HOI_LAI'


def test_hours_day_filter_unknown_is_not_closed():
    result = ask('Đại Nội hôm nay mở cửa mấy giờ và giá vé?', 'HOI_GIO_GIA', people=3)
    assert '08:00–17:00' in result['answer'] and '600.000 đ' in result['answer']
    result = ask('Giờ mở cửa ngày mai?', 'HOI_GIO_GIA', placeId=1)
    assert result['status'] == 'THIEU_DU_LIEU' and 'đóng cửa' not in result['answer']
    assert ask('Chùa Thiên Mụ có đang mở cửa?', 'HOI_GIO_GIA')['status'] == 'THIEU_DU_LIEU'


def test_food_lodging_scope_and_unknown_price():
    food = ask('Quán ăn quanh Đại Nội', 'TIM_AN_UONG', people=2)
    assert food['keys'] == ['service:1'] and '160.000 đ' in food['answer']
    hotel = ask('Tìm homestay', 'TIM_LUU_TRU', people=3, placeId=1)
    assert hotel['keys'] == ['service:2'] and '2 phòng: 1.000.000 đ/đêm' in hotel['answer']
    assert ask('Khách sạn', 'TIM_LUU_TRU', provinceId=8)['status'] == 'THIEU_DU_LIEU'
    assert ask('Quán ăn', 'TIM_AN_UONG', area='Phố cổ Hội An')['keys'] == []
    missing = ask('Giá homestay?', 'TIM_LUU_TRU', [dict(STAY, price=None)])
    assert missing['status'] == 'THIEU_DU_LIEU' and 'miễn phí' not in missing['answer']


def test_activities_snapshot():
    today = ask('Trải nghiệm hôm nay còn chỗ?', 'TIM_TRAI_NGHIEM', placeId=1)
    assert 'hết chỗ' in today['answer'] and '7 chỗ' not in today['answer']
    tomorrow = ask('Trải nghiệm ngày mai', 'TIM_TRAI_NGHIEM', people=2)
    assert 'còn 2 chỗ' in tomorrow['answer'] and 'thời điểm tra cứu' in tomorrow['answer']
    group = ask('Trải nghiệm ngày mai', 'TIM_TRAI_NGHIEM', people=3)
    assert 'không có khung giờ đủ chỗ' in group['answer']
    assert ask('Trải nghiệm', 'TIM_TRAI_NGHIEM', placeId=2)['keys'] == []


def test_gps_requires_opt_in_distances_and_no_coordinates():
    rows = [dict(PALACE, lat=14.123456, lng=108.123456), TEMPLE]
    missing = ask('Gần đây', 'TIM_GAN_TOI', rows)
    assert missing['status'] == 'HOI_LAI' and 'GPS' in missing['answer'] and not missing['keys']
    rows = [dict(rows[0], distanceKm=4.5), dict(TEMPLE, distanceKm=0), dict(FOOD, distanceKm=1)]
    result = ask('Gần tôi', 'TIM_GAN_TOI', rows)
    assert result['keys'] == ['place:2', 'place:1'] and 'đường chim bay' in result['answer']
    assert '123456' not in str(result)
    assert ask('Quán ăn gần tôi', 'TIM_GAN_TOI', rows)['keys'] == ['service:1']


@pytest.mark.parametrize(('q', 'key'), [('Điểm yêu thích của tôi', 'place:1'), ('Nơi tôi đã ghé', 'place:2'), ('Hành trình đang đi', 'trip:9')])
def test_personal_consent(q, key):
    rows = CATALOG + [dict(kind='trip', id=9, name='Chuyến đi', description='Điểm tiếp theo: Đại Nội')]
    denied = ask(q, 'TIM_DI_TICH', rows, personalized=False)
    assert denied['status'] == 'HOI_LAI' and not denied['keys'] and 'Đại Nội' not in str(denied)
    assert ask(q, 'TIM_DI_TICH', rows, personalized=True)['keys'] == [key]


def test_mission_and_challenge_scope():
    mission = dict(kind='mission', id=7, placeId=1, name='Đọc và nhớ', description='Đọc câu chuyện')
    challenge = dict(kind='challenge', id=8, placeId=2, name='Hành trình mới')
    rows = [*CATALOG, mission, challenge]
    result = ask('Nhiệm vụ tại Đại Nội?', 'HOI_NHIEM_VU', rows)
    assert result['keys'] == ['mission:7'] and '/nhiem-vu' in result['answer']
    assert ask('Thử thách nào?', 'HOI_NHIEM_VU', rows)['keys'][0] == 'challenge:8'


def test_faq_prefers_curated_answer_and_no_false_positive():
    faq = dict(kind='faq', id=3, name='Cách lưu hành trình?', description='Hướng dẫn đã duyệt.')
    rows = [faq, *CATALOG]
    assert match_faq('Luu hanh trinh the nao?', rows) is faq
    assert match_faq('Cách hủy hành trình?', rows) is None
    assert match_faq('', rows) is None
    result = ask('Cách lưu hành trình?', 'HUONG_DAN_WEB', rows)
    assert result['keys'] == ['faq:3'] and result['answer'] == faq['description']
    assert match_faq('Cách lưu hành trình?', CATALOG) is None


@pytest.mark.parametrize(('q', 'route'), [('Check-in thế nào?', '/check-in'), ('Lưu hành trình?', '/hanh-trinh'),
                                         ('Gửi đóng góp?', '/dong-gop'), ('Vé trải nghiệm?', '/yeu-cau-tham-gia'),
                                         ('Sổ tay ở đâu?', '/so-tay'), ('Cách tham gia thử thách?', '/nhiem-vu')])
def test_local_website_help(q, route):
    assert route in ask(q, 'HUONG_DAN_WEB', [])['answer']


def test_service_and_activity_names_with_price_intent():
    assert ask('Giá Bếp Cố Đô?', 'HOI_GIO_GIA')['keys'] == ['service:1']
    assert ask('Vẽ tranh giá bao nhiêu?', 'HOI_GIO_GIA')['keys'] == ['activity:7']


def test_web_and_personal_queries_under_broader_labels():
    assert '/check-in' in ask('Cách check-in?', 'HOI_NHIEM_VU')['answer']
    assert '/yeu-thich' in ask('Xem yêu thích ở đâu?', 'HUONG_DAN_WEB')['answer']
    rows = [PALACE, dict(STAY, favorite=True)]
    assert ask('Homestay yêu thích của tôi', 'HUONG_DAN_WEB', rows, personalized=True)['keys'] == ['service:2']
    assert ask('Điểm tiếp theo?', 'UNKNOWN', [], personalized=True)['status'] == 'THIEU_DU_LIEU'


def test_dimensions_are_not_years_and_century_is_not_exact_year():
    source = dict(PALACE, content='Công trình được xây dựng từ 1500 viên gạch. Công trình được xây dựng vào thế kỷ XI.')
    assert ask('Đại Nội xây năm nào?', rows=[source])['status'] == 'THIEU_DU_LIEU'
    assert 'thế kỷ XI' in ask('Đại Nội xây thế kỷ nào?', rows=[source])['answer']


def test_unknown_and_no_in_place_mutation():
    rows = deepcopy(CATALOG)
    assert ask('Thời tiết ngày mai?', 'UNKNOWN', rows)['status'] != 'OK'
    ask('Điểm tham quan', 'TIM_DI_TICH', rows, personalized=True, interests=['kiến trúc'])
    assert rows == CATALOG
