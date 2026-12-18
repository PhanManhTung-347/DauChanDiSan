"""API-level tests with synthetic catalog fixtures, no Firebase or database connections."""
from fastapi.testclient import TestClient
import pytest

from app.main import app

CATALOG = [
    {'kind': 'province', 'id': 2, 'name': 'Huế', 'provinceId': 2, 'province': 'Huế'},
    {'kind': 'province', 'id': 3, 'name': 'Hà Nội', 'provinceId': 3, 'province': 'Hà Nội'},
    {'kind': 'province', 'id': 1, 'name': 'Đà Nẵng', 'provinceId': 1, 'province': 'Đà Nẵng'},
]
for i, (pid, city, name) in enumerate([(2, 'Huế', 'Đại Nội Huế'), (2, 'Huế', 'Chùa Thiên Mụ'),
                                      (3, 'Hà Nội', 'Hoàng thành Thăng Long'), (1, 'Đà Nẵng', 'Phố cổ Hội An')], 1):
    CATALOG.append({'kind': 'place', 'id': i, 'name': name, 'area': name, 'provinceId': pid, 'province': city,
                    'hours': [], 'price': 50000, 'duration': 60, 'lat': 16.45, 'lng': 107.6,
                    'description': 'Dữ liệu kiểm thử', 'content': 'Điểm tham quan dùng trong kiểm thử.'})


@pytest.fixture(scope='module')
def client():
    with TestClient(app) as client:
        yield client


def turn(client, question, ctx=None, previous=None, catalog=None):
    payload = dict(today='2026-12-18', question=question, context=ctx or {}, catalog=CATALOG if catalog is None else catalog)
    nlu = client.post('/v1/understand', json=payload)
    assert nlu.status_code == 200
    reply = client.post('/v1/respond', json={**payload, **nlu.json(), 'previous': previous or []})
    assert reply.status_code == 200
    data = reply.json()
    assert data['answer'] and data['status'] in {'HOI_LAI', 'OK', 'THIEU_DU_LIEU'}
    return data


def test_readiness_and_isolation(client, monkeypatch):
    assert client.get('/health/ready').json()['ready']
    monkeypatch.setenv('AI_INTERNAL_KEY', 'fixture')
    assert client.get('/health/ready').status_code == 403
    assert client.get('/health/ready', headers={'X-AI-Key': 'fixture'}).status_code == 200
    assert client.post('/v1/understand', headers={'X-AI-Key': 'fixture'}, json={'question':'x'*2701}).status_code == 422


def test_faq_lifecycle(client):
    question = 'Quy tắc kiểm thử cổng số 9812 là gì?'
    fixture = dict(kind='faq', id=71, name=question, description='Nội dung chỉ dành cho bộ thử tích hợp.')
    one = turn(client, question, catalog=[fixture])
    assert one['answer'] == fixture['description'] and one['keys'] == ['faq:71']
    two = turn(client, question, one['context'], catalog=[])
    assert fixture['description'] not in two['answer'] and not two['keys']


def test_no_catalog_leak(client):
    q = 'Giá vé Đại Nội Huế bao nhiêu?'
    one = turn(client, q)
    assert 'place:1' in one['keys']
    two = turn(client, q, one['context'], catalog=[])
    assert not two['keys'] and '50.000' not in two['answer']


SCENARIOS = [
    ('Lập hành trình đi Huế 3 ngày cho 2 người, tổng 5 triệu', 'Nếu đi 4 người thì sao?', 2, 3, 4, 5_000_000),
    ('Lập lịch đi Huế 2 ngày, 2 người, 1 triệu mỗi người', 'Đổi thành 3 người', 2, 2, 3, 3_000_000),
    ('Lập lịch đi Hà Nội 3 ngày cho 4 người', 'Tổng ngân sách 7 triệu', 3, 3, 4, 7_000_000),
    ('Lập lịch đi Huế 2 ngày cho 3 người', 'Thay thành 4 ngày', 2, 4, 3, None),
    ('lap lich di hue 3 ngay cho 2 nguoi', '4 nguoi thi sao?', 2, 3, 4, None),
    ('Lập lịch đi Huế 4 ngày cho 2 người', 'Ngày mai xuất phát', 2, 4, 2, None),
    ('Lập hành trình đi Hà Nội 2 ngày cho 2 người', 'Đổi ngân sách thành 3tr', 3, 2, 2, 3_000_000),
    ('Lập kế hoạch đi Huế 2 ngày cho 4 người', 'Ưu tiên tiết kiệm', 2, 2, 4, None),
    ('Lập lịch đi Hội An 3 ngày cho 2 người', 'Đổi thành 4 người', 1, 3, 4, None),
    ('Lập lịch Huế 3 ngày cho 2 người', 'Tính lại tổng chi phí', 2, 3, 2, None),
    ('Lên kế hoạch đi Hà Nội 2 ngày, 2 người', 'Còn 1 người thôi', 3, 2, 1, None),
    ('Lập lịch đi Huế 2 ngày, 3 người', 'Nếu đi 5 người thì sao?', 2, 2, 5, None),
    ('Lập hành trình đi Hà Nội 4 ngày, 5 người', 'Ngân sách 5000k', 3, 4, 5, 5_000_000),
    ('Lập lịch Huế 3 ngày cho 2 người', 'Mỗi người 2 triệu', 2, 3, 2, 4_000_000),
    ('Lập lịch Huế 3 ngày cho 2 người, 5 triệu', 'Tăng lên 7 triệu', 2, 3, 2, 7_000_000),
    ('Lập lịch Huế 3 ngày cho 2 người, 5 triệu', '2 triệu mỗi người', 2, 3, 2, 4_000_000),
    ('Lập lịch Huế 3 ngày 2 đêm, 4 người', 'Đi 2 ngày thôi', 2, 2, 4, None),
    ('Lập hành trình Hà Nội 2 ngày cho 2 người', 'Đi 3 ngày, 4 người', 3, 3, 4, None),
    ('Lập lịch Huế 3N2Đ cho 4 người', 'Đổi thành 2 người, tổng 3 triệu', 2, 3, 2, 3_000_000),
    ('Lập lịch Huế 3 ngày cho 2 người', 'Ngân sách 5.000.000đ', 2, 3, 2, 5_000_000),
    ('Lập lịch đi Hà Nội 3 ngày cho 2 người', 'Nếu chỉ có 2 triệu?', 3, 3, 2, 2_000_000),
    ('Lập lịch Huế 3 ngày cho 2 người', 'Đổi sang Hà Nội', 3, 3, 2, None),
    ('Lập hành trình đi Hội An 3 ngày cho 2 người', 'Ngân sách 5 triệu cho cả nhóm', 1, 3, 2, 5_000_000),
    ('Lập lịch Huế 3 ngày cho 2 người', 'Thêm trải nghiệm ngày thứ hai', 2, 3, 2, None),
    ('Lập hành trình Huế 2 ngày cho 3 người', 'Bỏ điểm cuối cùng', 2, 2, 3, None),
    ('Lập lịch Huế 3 ngày cho 2 người', 'Đổi khách sạn rẻ hơn', 2, 3, 2, None),
    ('Lập lịch Hà Nội 3 ngày cho 2 người', 'Đổi thành 4 người, mỗi người 1 triệu', 3, 3, 4, 4_000_000),
    ('Lập lịch Huế 3 ngày cho 2 người', 'Tôi thích lịch sử', 2, 3, 2, None),
    ('Lập lịch đi Huế 3 ngày cho 2 người', 'Bỏ bữa trưa ngày 1', 2, 3, 2, None),
    ('Lập lịch Huế 2 ngày cho 2 người', 'Chọn phương án thoải mái', 2, 2, 2, None),
]


@pytest.mark.parametrize('start,follow,pid,days,people,budget', SCENARIOS)
def test_context(client, start, follow, pid, days, people, budget):
    one = turn(client, start)
    assert one['points'], one
    two = turn(client, follow, one['context'], one['points'])
    ctx = two['context']
    assert (ctx.get('provinceId'), ctx.get('days'), ctx.get('people'), ctx.get('budget')) == (pid, days, people, budget), two
    if 'Ngày mai' in follow:
        assert ctx.get('departure') == '2026-12-19'
    if 'tiết kiệm' in follow:
        assert ctx['mode'] == 'economy'
    if two['points']:
        assert two['costs']['total'] == sum((p.get('donGiaVnd') or 0)*(p.get('soLuongTinhGia') or 0) for p in two['points'])
