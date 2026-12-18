"""Tests for Vietnamese social chitchat, mixed greetings, and preference destination advice."""
from fastapi.testclient import TestClient
import pytest

from app.main import app
from app.nlu import social

CATALOG = [
    {'kind': 'province', 'id': 1, 'name': 'Đà Nẵng', 'provinceId': 1, 'province': 'Đà Nẵng'},
    {'kind': 'province', 'id': 2, 'name': 'Huế', 'provinceId': 2, 'province': 'Huế'},
    {'kind': 'place', 'id': 1, 'name': 'Phố cổ Hội An', 'provinceId': 1, 'province': 'Đà Nẵng',
     'area': 'Phố cổ Hội An', 'hours': [], 'price': 120000, 'duration': 90, 'lat': 15.88, 'lng': 108.33,
     'description': 'Tìm hiểu không gian phố cổ và kiến trúc nhà phố.'},
    {'kind': 'place', 'id': 2, 'name': 'Làng gốm Thanh Hà', 'provinceId': 1, 'province': 'Đà Nẵng',
     'area': 'Làng gốm Thanh Hà', 'hours': [], 'price': 35000, 'duration': 60, 'lat': 15.88, 'lng': 108.30,
     'description': 'Tìm hiểu cách tạo hình và nung gốm truyền thống.'},
    {'kind': 'place', 'id': 4, 'name': 'Đại Nội Huế', 'provinceId': 2, 'province': 'Huế',
     'area': 'Đại Nội Huế', 'hours': [], 'price': 200000, 'duration': 120, 'lat': 16.47, 'lng': 107.58,
     'description': 'Tìm hiểu bố cục và kiến trúc khu vực cung đình.'},
    {'kind': 'place', 'id': 8, 'name': 'Chùa Thiên Mụ', 'provinceId': 2, 'province': 'Huế',
     'area': 'Chùa Thiên Mụ', 'hours': [], 'price': 0, 'duration': 60, 'lat': 16.45, 'lng': 107.55,
     'description': 'Ngôi chùa trên đồi Hà Khê, bên dòng sông Hương.'},
    {'kind': 'activity', 'id': 2, 'placeId': 1, 'provinceId': 1, 'name': 'Đi bộ tìm hiểu kiến trúc phố cổ',
     'description': 'Dạo phố và nghe giới thiệu các chi tiết kiến trúc.', 'price': 150000, 'slots': []},
]


@pytest.fixture(scope='module')
def client():
    with TestClient(app) as c:
        yield c


def turn(client, question, ctx=None, previous=None):
    payload = dict(today='2026-12-18', question=question, context=ctx or {}, catalog=CATALOG)
    nlu = client.post('/v1/understand', json=payload)
    assert nlu.status_code == 200
    resp = client.post('/v1/respond', json={**payload, **nlu.json(), 'previous': previous or []})
    assert resp.status_code == 200
    return nlu.json(), resp.json()


@pytest.mark.parametrize(('phrase', 'expected_tag'), [
    ('Xin chào', 'hello'),
    ('Chào buổi sáng bạn ơi', 'hello'),
    ('alo alo', 'hello'),
    ('hi bro', 'hello'),
    ('👋', 'hello'),
    ('Tạm biệt nhé', 'bye'),
    ('Tôi đi ngủ đây', 'bye'),
    ('ngủ ngon nha', 'bye'),
    ('Cảm ơn bạn rất nhiều', 'thanks'),
    ('ok cảm ơn nha', 'thanks'),
    ('🙏', 'thanks'),
    ('oke bạn', 'ok'),
    ('Vậy thôi', 'ok'),
    ('Hay quá', 'praise'),
    ('Bạn là ai?', 'identity'),
    ('Bạn có thể làm gì cho tôi?', 'identity'),
    ('tôi đẹp trai không?', 'looks'),
    ('Toi dep trai ko', 'looks'),
    ('thấy tui đẹp trai không', 'looks'),
    ('Bạn có người yêu chưa?', 'romance'),
    ('Tôi yêu bạn', 'romance'),
    ('Bạn ăn cơm chưa?', 'daily'),
    ('Bạn có khỏe không?', 'daily'),
    ('Tôi buồn quá', 'mood'),
    ('huhu', 'mood'),
    ('kể chuyện cười đi', 'fun'),
    ('hahaha', 'laugh'),
    ('😂', 'laugh'),
    ('câu trả lời sai rồi', 'feedback'),
    ('xin lỗi mình gõ nhầm', 'sorry'),
    ('mấy giờ rồi bạn?', 'clock'),
    ('hôm nay là thứ mấy?', 'date'),
])
def test_social_classification(phrase, expected_tag):
    assert social.classify(phrase) == expected_tag


@pytest.mark.parametrize(('question', 'expected_intent'), [
    ('Chào bạn, giá vé Đại Nội Huế bao nhiêu?', 'HOI_GIO_GIA'),
    ('Cảm ơn bạn, lập lịch Huế 2 ngày cho 2 người', 'LAP_HANH_TRINH'),
    ('Xin chào, cho mình hỏi lịch sử Chùa Thiên Mụ', 'HOI_VAN_HOA'),
    ('Tôi thích đi dạo phố thì nên đi du lịch ở đâu', 'TIM_DI_TICH'),
])
def test_courtesy_does_not_swallow_domain_queries(client, question, expected_intent):
    nlu, resp = turn(client, question)
    assert nlu['intent'] == expected_intent
    assert resp.get('intent') != 'XA_GIAO'


def test_social_and_preference_preserve_active_plan(client):
    _, first = turn(client, 'Lập lịch Huế 2 ngày cho 2 người')
    assert first['points']
    plan_ctx = first['context']

    nlu_looks, looks = turn(client, 'tôi đẹp trai không?', plan_ctx, first['points'])
    assert nlu_looks['intent'] == 'UNKNOWN'
    assert looks['intent'] == 'XA_GIAO'
    assert looks['keys'] == []
    assert looks['points'] == []
    assert looks['context'] == plan_ctx

    nlu_date, dt = turn(client, 'hôm nay thứ mấy?', plan_ctx, first['points'])
    assert nlu_date['intent'] == 'UNKNOWN'
    assert '18/12/2026' in dt['answer']
    assert dt['context'] == plan_ctx

    nlu_walk, walk = turn(client, 'Tôi thích đi dạo phố thì nên đi du lịch ở đâu', plan_ctx, first['points'])
    assert nlu_walk['intent'] == 'TIM_DI_TICH'
    assert walk['points'] == []
    assert walk['keys'][0] == 'place:1'
    assert 'Phố cổ Hội An' in walk['answer']
    assert walk['context'] == plan_ctx

    _, pottery = turn(client, 'Tôi thích tìm hiểu làng nghề gốm thì nên đi đâu?', plan_ctx, first['points'])
    assert pottery['keys'][0] == 'place:2'
    assert 'Làng gốm Thanh Hà' in pottery['answer']

    _, temple = turn(client, 'Tôi thích đi chùa yên tĩnh nên đi đâu?', plan_ctx, first['points'])
    assert temple['keys'][0] == 'place:8'
    assert 'Chùa Thiên Mụ' in temple['answer']

    # Active plan can still be edited right after social & recommendation turns.
    _, follow = turn(client, 'Nếu đi 4 người thì sao?', walk['context'], first['points'])
    assert follow['context']['people'] == 4
    assert follow['context']['provinceId'] == 2
