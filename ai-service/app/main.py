"""Private, stateless Python worker. The .NET gateway owns all user and SQL access."""
from contextlib import asynccontextmanager
from datetime import date
from typing import Any
import os
import re
import secrets
import unicodedata

from fastapi import FastAPI, Request
from fastapi.responses import JSONResponse
from pydantic import BaseModel, Field

from app import nlu, knowledge, planner


class Question(BaseModel):
    question: str = Field(min_length=1, max_length=2700)
    context: dict[str, Any] = Field(default_factory=dict)
    catalog: list[dict[str, Any]] = Field(max_length=10000)
    today: date
    options: dict[str, Any] = Field(default_factory=dict)


class Turn(Question):
    intent: str = Field(max_length=40)
    clarify: str | None = None
    previous: list[dict[str, Any]] = Field(default_factory=list, max_length=300)


@asynccontextmanager
async def startup(app: FastAPI):
    nlu.load_model()
    probe = nlu.understand('Tìm di sản ở Huế', {}, [], date.today().isoformat(), {})
    if not probe.get('intent'):
        raise RuntimeError('NLU startup test failed')
    yield


app = FastAPI(lifespan=startup, docs_url=None, redoc_url=None, openapi_url=None)


@app.middleware('http')
async def internal_only(request: Request, call_next):
    key = os.getenv('AI_INTERNAL_KEY')
    if key and not secrets.compare_digest(request.headers.get('X-AI-Key', '').encode(), key.encode()):
        return JSONResponse({}, status_code=403)
    if int(request.headers.get('content-length') or 0) > 8_388_608:
        return JSONResponse({}, status_code=413)
    return await call_next(request)


@app.get('/health/ready')
def ready():
    return {'ready': True, 'model': 'dcds-vi-v3'}


@app.post('/v1/understand')
def understand(q: Question):
    return nlu.understand(q.question, q.context, q.catalog, q.today.isoformat(), q.options)


def point_key(point):
    for kind, field in [('place', 'diSanId'), ('activity', 'traiNghiemId'), ('service', 'dichVuId')]:
        if point.get(field):
            return f'{kind}:{point[field]}'
    raise ValueError('Invalid itinerary point')


def folded(text):
    text = unicodedata.normalize('NFD', text.lower().replace('đ', 'd'))
    return re.sub('[^a-z0-9]+', ' ', ''.join(x for x in text if not unicodedata.combining(x))).strip()


@app.post('/v1/respond')
def respond(q: Turn):
    ctx = dict(q.context)
    today = q.today.isoformat()
    intent = q.intent
    text = folded(q.question)
    data = {'points': [], 'keys': [], 'status': 'OK', 'warnings': [], 'suggestions': [], 'context': ctx}
    faq = knowledge.match_faq(q.question, q.catalog)
    if faq:
        return {**data, 'answer': faq['description'], 'keys': [f"faq:{faq['id']}"], 'intent': 'FAQ'}
    if q.clarify:
        return {**data, 'answer': q.clarify, 'status': 'HOI_LAI'}
    if intent in {'LAP_HANH_TRINH', 'LAP_THEO_NGAN_SACH', 'SUA_HANH_TRINH'}:
        ctx['intent'] = intent
        result = planner.plan(q.question, ctx, q.catalog, q.previous, today)
        if result['points']:
            result['context']['hasPlan'] = True
            result['keys'] = list(dict.fromkeys(map(point_key, result['points'])))
            result['suggestions'] = ['Tính lại tổng chi phí', 'Đổi khách sạn rẻ hơn', 'Nếu đi 4 người thì sao?']
            used = set(result['keys'])
            if any(x.get('demo') and f"service:{x['id']}" in used for x in q.catalog if x['kind'] == 'service'):
                result.setdefault('warnings', []).append('Giá dịch vụ mẫu chỉ dùng để minh họa dự toán, không phải báo giá đặt chỗ.')
        else:
            result.setdefault('status', 'HOI_LAI' if '?' in result['answer'] else 'THIEU_DU_LIEU')
        return {**data, **result}
    if intent == 'UNKNOWN':
        tag = nlu.social.classify(q.question)
        if tag:
            return {**data, **nlu.social.reply(tag, q.today)}
    if intent == 'TIM_DI_TICH' and nlu.asks_destination(text):
        scope, _, _ = nlu.locate(text, q.catalog, {})
        nlu.slots.preferences(text, scope)
        return {**data, **knowledge.recommend(q.question, scope, q.catalog)}
    result = knowledge.respond(q.question, intent, ctx, q.catalog, today)
    keys = set(result.get('keys', []))
    places = {x['id'] if x['kind'] == 'place' else x.get('placeId') for x in q.catalog
              if x['kind'] in {'place', 'material'} and f"{x['kind']}:{x['id']}" in keys}
    if len(places) == 1 and not ctx.get('placeId') and not ctx.get('hasPlan'):
        ctx['placeId'] = places.pop()
    if any(x.get('demo') and f"service:{x['id']}" in keys for x in q.catalog if x['kind'] == 'service'):
        data['warnings'].append('Danh sách có dịch vụ mẫu của bản Demo. Giá chỉ mang tính tham khảo.')
    return {**data, **result}
