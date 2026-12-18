"""Rules shared by new plans and edits. All times are local minutes, money is VND."""

from dataclasses import dataclass
from datetime import date, timedelta
from math import asin, ceil, cos, radians, sin, sqrt
import re
import unicodedata


IDS = {"place": "diSanId", "activity": "traiNghiemId", "service": "dichVuId"}
UNITS = {"tickets": "NGUOI_LUOT", "activities": "NGUOI_LUOT",
         "lodging": "PHONG_DEM", "food": "NGUOI_BUA"}
MEALS = {420: "Ăn sáng", 720: "Ăn trưa", 1080: "Ăn tối"}


class Clarify(ValueError):
    """Do not publish a new proposal when the request cannot be applied safely."""


def normalize(text: str | None) -> str:
    text = unicodedata.normalize("NFD", (text or "").casefold().replace("đ", "d"))
    text = "".join(c for c in text if not unicodedata.combining(c))
    return " ".join(re.findall(r"[a-z0-9]+", text))


def key(row: dict) -> str:
    return f"{row['kind']}:{row['id']}"


def point_key(point: dict) -> str:
    keys = [f"{kind}:{point[field]}" for kind, field in IDS.items() if point.get(field) is not None]
    if len(keys) != 1:
        raise Clarify("Lịch cũ có điểm không rõ định danh. Bạn muốn lập lại lịch không?")
    return keys[0]


def category(row: dict) -> str:
    if row["kind"] == "service":
        return "food" if row["type"] == "QUAN_AN" else "lodging"
    return "tickets" if row["kind"] == "place" else "activities"


def price(row: dict) -> int | None:
    value = row.get("price")
    # JSON decimal(14,0) can arrive as either 45000 or 45000.0.
    if (value is not None and not isinstance(value, (bool, str)) and
            0 <= value <= 99_999_999_999_999 and value == int(value)):
        return int(value)
    return None


def quantity(row: dict, people: int) -> int:
    if category(row) == "lodging":
        capacity = row["capacity"]
        return (people + capacity - 1) // capacity
    return people


def amount(row: dict, people: int) -> int | None:
    unit = price(row)
    return None if unit is None else unit * quantity(row, people)


def minute(value: str | None) -> int | None:
    match = re.fullmatch(r"([01]\d|2[0-3]):([0-5]\d)(?::00)?", value or "")
    return int(match[1]) * 60 + int(match[2]) if match else None


def clock(value: int) -> str:
    return f"{value // 60:02}:{value % 60:02}"


def day_date(ctx: dict, day: int) -> date | None:
    if ctx.get("departure"):
        return date.fromisoformat(ctx["departure"]) + timedelta(days=day - 1)
    return None


def windows(row: dict, when: date | None):
    hours = row.get("hours")
    if not hours:
        yield 0, 1440  # tentative only; the response flags unverified hours
        return
    for h in hours:
        if h.get("day") not in range(1, 8) or (when and h["day"] != when.isoweekday()):
            continue
        start, end = minute(h.get("open")), minute(h.get("close"))
        if start is not None and end is not None and start < end:
            yield start, end


def sessions(row: dict, when: date | None, people: int):
    if not when:
        return
    for slot in row.get("slots") or []:
        if slot.get("date") != when.isoformat() or (slot.get("remaining") or 0) < people:
            continue
        start, end = minute(slot.get("start")), minute(slot.get("end"))
        if start is not None and end is not None and start < end:
            if any(a <= start and end <= b for a, b in windows(row, when)):
                yield start, end


def distance(a: dict | None, b: dict) -> float | None:
    if not a or any(r.get(k) is None for r in (a, b) for k in ("lat", "lng")):
        return None
    if any(abs(r["lat"]) > 90 or abs(r["lng"]) > 180 for r in (a, b)):
        return None
    lat1, lng1, lat2, lng2 = map(radians, (a["lat"], a["lng"], b["lat"], b["lng"]))
    h = sin((lat2 - lat1) / 2)**2 + cos(lat1) * cos(lat2) * sin((lng2 - lng1) / 2)**2
    return 12742 * asin(sqrt(min(1, h)))


def transfer(a: dict, b: dict) -> int:
    km = distance(a, b)
    return 10 if km is None else ceil(km * 60 / 25)


def duration(row: dict) -> int:
    minutes = row.get("duration")
    if isinstance(minutes, int) and minutes > 0:
        return minutes
    return {"food": 45, "lodging": 30, "tickets": 60}[category(row)]


@dataclass(frozen=True)
class Stop:
    row: dict
    day: int
    start: int
    end: int
    order: int = 0

    def fits(self, stops: list["Stop"]) -> bool:
        return all(s.day != self.day or
                   s.end + transfer(s.row, self.row) <= self.start or
                   self.end + transfer(self.row, s.row) <= s.start for s in stops)

    def point(self, people: int) -> dict:
        group = category(self.row)
        label = {"food": MEALS.get(self.start, "Ăn uống"), "lodging": "Lưu trú",
                 "tickets": "Tham quan", "activities": "Trải nghiệm"}[group]
        unit = price(self.row)
        # TripPlanValidation.HasValidPrice: either all three fields are set or none are.
        return {
            "ngay": self.day, "thuTu": self.order, "gio": clock(self.start) + ":00",
            **{field: self.row["id"] if self.row["kind"] == kind else None
               for kind, field in IDS.items()},
            "ghiChu": f"{label} — {self.row['name']}"[:250],
            "donGiaVnd": unit,
            "soLuongTinhGia": quantity(self.row, people) if unit is not None else None,
            "donViTinhGia": UNITS[group] if unit is not None else None,
        }
