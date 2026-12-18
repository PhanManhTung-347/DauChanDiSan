"""Request-local retrieval. The caller supplies only approved, visible records."""

import re
import unicodedata

from sklearn.feature_extraction.text import TfidfVectorizer


def norm(text: str | None) -> str:
    text = unicodedata.normalize('NFD', (text or '').lower().replace('đ', 'd'))
    return re.sub('[^a-z0-9]+', ' ', ''.join(c for c in text if not unicodedata.combining(c))).strip()


def has(text: str, pattern: str) -> bool:
    return bool(re.search(rf'\b(?:{pattern})\b', text))


def contains(text: str, phrase: str) -> bool:
    return bool(phrase and f' {phrase} ' in f' {text} ')


def scores(query: str, documents: list[str]) -> list[float]:
    """Fit with the query so out-of-vocabulary terms lower similarity too."""
    if not query or not documents:
        return [0.0] * len(documents)
    vectors = TfidfVectorizer(token_pattern=r'\b\w+\b', ngram_range=(1, 2)).fit_transform([query, *documents])
    return (vectors[1:] @ vectors[0].T).toarray().ravel().tolist()


def _faq_topic(text: str) -> str:
    return ' '.join(re.sub(r'\b(?:lam the nao de|nhu the nao|lam sao de|the nao|toi muon|cho minh hoi|huong dan|cach|xin|vay|duoc khong|a)\b', '', text).split())


def match_faq(question: str, catalog: list[dict]) -> dict | None:
    """Only match close paraphrases; don't route by a shared place or generic verb."""
    q = norm(question)
    faqs = [r for r in catalog if r['kind'] == 'faq' and (r.get('description') or '').strip() and norm(r['name'])]
    if not q or not faqs:
        return None
    topic = _faq_topic(q)
    candidates = []
    for row in faqs:
        name = norm(row['name'])
        if q == name:
            return row
        label = _faq_topic(name)
        shared = set(label.split()) & set(topic.split())
        if len(shared) >= 2 and len(shared) >= .8 * max(len(label.split()), len(topic.split())):
            candidates.append((row, label))
    similarity = scores(topic, [label for _, label in candidates])
    if not similarity or max(similarity) < .62:
        return None
    if len(similarity) > 1 and max(similarity) - sorted(similarity)[-2] < .06:
        return None
    return candidates[similarity.index(max(similarity))][0]


# Dates are evidence for a specific event, never a property of the whole document.
_EVENTS = (
    'xay(?: dung)?|khoi cong|khoi dung|khoi tao|dung len|kien thiet',
    'ghi danh|cong nhan|xep hang|vinh danh',
    'trung tu|ton tao|phuc dung|tu bo',
    'hoan thanh|khanh thanh|hoan tat',
    'thanh lap|sang lap|ra doi|hinh thanh|thanh hinh',
    'tro thanh kinh do|dinh do|dung do',
)
_YEAR = r'(?:(?:nam|vao|tu|khoang) \d{3,4}|[12]\d{3})(?! (?:m|m2|km|ha|nguoi|vien|bac|nam))'
_CENTURY = r'the ki [ivxlcdm0-9]+|the ky [ivxlcdm0-9]+'


def asks_date(q: str) -> bool:
    return has(q, r'nam nao|nam bao nhieu|bao nhieu nam|nam may|khi nao|bao gio|thoi diem nao|the k[yi] (?:nao|may)|tu luc nao|nam \d{3,4}|moc nam|nien dai|nam (?:duoc )?(?:xay|thanh lap|khoi cong|ghi danh|trung tu|hoan thanh|cong nhan|hinh thanh)|vao nam$')


def _date_evidence(q: str, text: str) -> bool:
    date = _CENTURY if has(q, 'the ky|the ki') else _YEAR
    if not has(q, 'nam|the ky|the ki'):
        date += '|' + _CENTURY
    event = next((pattern for pattern in _EVENTS if has(q, pattern)), None)
    if not event and has(q, 'unesco'):
        event = _EVENTS[1]
    if not event:
        return False  # A bare "năm nào?" does not identify which event to date.
    # Reject other events' years, even in the same sentence.
    for clause in re.split(r'[,;:]|\b(?:và|nhưng|sau đó)\b', text.lower()):
        part = norm(clause)
        if not has(part, event) or not has(part, date):
            continue
        if any(has(part, e) for e in _EVENTS if e != event):
            continue
        if has(q, 'unesco') and not has(norm(text), 'unesco'):
            continue
        if all(contains(part, year) for year in re.findall(r'\b\d{3,4}\b', q)):
            return True
    return False


def _sentences(row: dict):
    for field in ('content', 'description'):
        text = (row.get(field) or '').replace('**', '')
        for sentence in re.split(r'(?<=[.!?])\s+|[\r\n]+', text):
            sentence = sentence.strip()
            if sentence and not sentence.startswith('#') and len(sentence) <= 650:
                yield sentence


_GENERIC = r'cho toi biet|cho minh biet|ke ve|gioi thieu|tim hieu|tom tat|thong tin|di tich|di san|tu lieu|lich su|van hoa|cau chuyen|co gi (?:hay|dac biet|thu vi|noi bat)|nhu the nao|la gi|noi day|noi nay|o day|nay|do|ve|cua|tai|hay|the nao|co gi|gi|toi|minh|muon|biet|duoc|nao|la|co|o|va|khong|vay|a'


def extracts(q: str, place: dict, materials: list[dict]) -> list[tuple[dict, str]]:
    """Return verbatim sentences with their exact row, not nearby source labels."""
    topic = q
    for field in ('name', 'province', 'area'):
        for word in norm(place.get(field)).split():
            topic = re.sub(rf'\b{word}\b', ' ', topic)
    topic = ' '.join(re.sub(rf'\b(?:{_GENERIC})\b', ' ', topic).split())
    dated = asks_date(q)
    candidates = []
    seen = set()
    for row in [*materials, place]:
        for sentence in _sentences(row):
            text = norm(sentence)
            if not text or text in seen or (dated and not _date_evidence(q, sentence)):
                continue
            seen.add(text)
            candidates.append((row, sentence, text))
    values = scores(topic, [text for _, _, text in candidates])
    ranked = sorted(zip(values, candidates), key=lambda pair: -pair[0])
    result = []
    for score, (row, sentence, text) in ranked:
        if not dated and topic:
            overlap = set(topic.split()) & set(text.split())
            terms = set(topic.split())
            if score < .065 or len(overlap) < min(2, len(terms)) or len(overlap) * 2 < len(terms):
                continue
        result.append((row, sentence))
        if len(result) == (1 if dated else 2):
            break
    return result
