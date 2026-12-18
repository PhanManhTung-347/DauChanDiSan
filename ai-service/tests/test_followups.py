from app.planner import plan
from app.nlu import understand


def test_explicit_activity_preserves_other_days():
    ctx = {'days': 2, 'people': 2, 'departure': '2026-12-21', 'provinceId': 7, 'intent': 'LAP_HANH_TRINH'}
    places = [dict(kind='place', id=i, name=f'Điểm {i}', provinceId=7, price=10000) for i in [1, 2]]
    clock = '2026-12-18'
    first = plan('Lên lịch', ctx, places, [], clock)
    slot = dict(date='2026-12-22', start='14:30', end='15:00', remaining=2)
    rows = places + [dict(kind='activity', id=5, name='Làm gốm', placeId=2, price=10000, provinceId=7, slots=[slot])]
    question = 'Ngày thứ hai thêm một trải nghiệm làm gốm'
    parsed = understand(question, first['context'], rows, clock, {})
    assert parsed['intent'] == 'SUA_HANH_TRINH'
    update = parsed['context'] | {'intent': parsed['intent']}
    result = plan(question, update, rows, first['points'], clock)
    assert result['points'][0] == first['points'][0]
    assert result['points'][-1]['traiNghiemId'] == 5
    assert result['points'][-1]['ngay'] == 2
    slot['remaining'] = 1
    assert not plan(question, update, rows, first['points'], clock)['points']


def test_compare_two_places():
    places = [dict(kind='place', id=i, name=n, provinceId=7) for i,n in enumerate(('Đại Nội Huế','Chùa Thiên Mụ'),1)]
    result = understand('So sánh Đại Nội Huế và Chùa Thiên Mụ', {}, places, '2026-12-18', {})
    assert result['intent']=='HOI_VAN_HOA' and not result['clarify']
