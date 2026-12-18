"""Whole-message social rules. A greeting must not swallow a travel request."""
import re
from datetime import date

from .text import normalize

# Match complete phrases, not isolated words: 'trai' also occurs in 'trải nghiệm',
# 'chua' can mean 'chưa' or 'chùa', and 'thich' is a genuine trip preference.
PERSON = r'(?:ban|cau|ad|admin|shop|bot|chatbot|tro ly|ai|anh|chi|em|bro|fen|ban oi|ban nhe|ban hien)'
HELLO = (rf'(?:xin chao|chao|hello+|helo+|he lo|hi+|hey+|yo+|a ?lo+|'
         rf'chao buoi (?:sang|trua|chieu|toi)|chao ngay moi|good (?:morning|afternoon|evening))'
         rf'(?: (?:{PERSON}|moi nguoi|ca nha))?|{PERSON} oi')
THANKS = (rf'(?:xin |da |rat )?(?:cam on|cam on nhieu|cam on rat nhieu|da ta|thank you|thank u|'
          rf'thanks+|thank|tks|thx|ty|camon)(?: {PERSON})?(?: nhieu| rat nhieu| so much| nhieu lam)?')
OK = r'(?:ok+|oke+|okey|okay|okie|oki|okela|duoc roi|dc roi|tot roi|hieu roi|ro roi|biet roi|uhm?|um+|vang|da|da vang|da ro|da hieu|dong y|vay thoi|thoi vay)'
END = r'(?: (?:a|nha+|nhe+|nhi|nha ban|ha|ne|vay|day|di|nhe ban|nha tro ly|oi|ban oi|do|roi|the|nao|ah|nha ad|ban|cau|ad|bot|tro ly)){0,3}'
NO = r'(?:khong+|ko+|k|kh|hong+|hok|hem|h0ng|hum|hong ta|khum|khong ta|hay khong)'
ME = r'(?:toi|minh|to|em|anh|chi|tao|tui|tau|t|mk|mik|min|ta)'
PRAISE = (r'(?:hay qua|hay lam|tuyet voi|tuyet qua|tot qua|tot lam|gioi qua|gioi lam|'
          r'thong minh qua|xuat sac|chuan qua|dung y qua|rat huu ich|huu ich qua|de thuong qua|pro qua|'
          r'dinh qua|qua dinh|qua hay|nice|good|great|cool|awesome|perfect|qua tuyet)')

# Each group is deliberately bounded; accents, punctuation and case are normalized
# once. No wildcard suffixes that would eat a request after a salutation.
_PATTERNS = {
    'hello': (rf'{HELLO}|co ai(?: o (?:day|do)| truc)? {NO}|oi|bat dau|start|test|testing|thu xem|ping|'
              rf'xin chao dau chan di san|(?:cho {ME} hoi|{ME} muon hoi)(?: mot chut| mot ti| ti| chut| xiu)?'),
    'bye': (rf'(?:{THANKS}(?: va)? )?(?:{ME} )?(?:tam biet|chao tam biet|bai bai|bye+|bye bye|byebye|good ?bye|see you|see ya|cya|'
            rf'hen gap lai|gap lai sau|ngu ngon|chuc (?:{PERSON} )?ngu ngon|di ngu(?: day| thoi)?|good night|gn|'
            rf'thoi nghi|nghi day|off day|di day|chuc (?:{PERSON} )?(?:mot ngay tot lanh|ngay vui|cuoi tuan vui ve))(?: {PERSON})?'),
    'thanks': rf'(?:(?:{OK}|{PRAISE}|ha+ha+|hi+hi+|he+he+) )?(?:{ME} )?{THANKS}',
    'ok': rf'{OK}(?: {PERSON})?',
    'praise': rf'(?:{PERSON} )?{PRAISE}(?: {THANKS})?',
    'self': rf'{ME} (?:la ai|ten (?:la )?gi)|{PERSON} (?:co )?biet {ME} la ai(?: {NO})?',
    'identity': (rf'{PERSON} (?:la ai|la gi|ten (?:la )?gi)|'
                 rf'(?:{PERSON} )?(?:la bot|la nguoi hay (?:may|bot|ai)|la (?:con )?nguoi(?: that)?|'
                 rf'co phai(?: la)? (?:con nguoi|nguoi that|nguoi|bot|robot|ai)|bao nhieu tuoi|may tuoi|sinh nam nao|que o dau|song o dau|'
                 rf'la nam hay nu|gioi tinh gi|co thong minh|biet noi tieng viet|'
                 rf'(?:lam duoc gi|co the lam gi|co the giup gi|giup(?: {ME})? duoc gi|biet lam gi)(?: cho {ME})?|'
                 rf'duoc (?:tao|lam|viet)(?: ra)? boi ai)(?: {NO})?|ten (?:cua )?{PERSON} (?:la )?gi|'
                 rf'ai (?:tao|lam|viet) ra {PERSON}|gioi thieu (?:ve )?(?:ban|ban than|minh)|who are you|what is your name|how old are you'),
    'looks': (rf'(?:(?:{PERSON} )?(?:thay|nghi|nhin) )?(?:(?:{ME}|hom nay|nhin {ME}) )?(?:co )?'
              rf'(?:dep trai|xinh gai|dep gai|xau trai|xau gai|trai dep|gai xinh|dep|xinh|xau|de thuong|dep zai|dep troai|cute|ngau|dth)'
              rf'(?: (?:{NO}|qua|lam|chua|khong nhi|khong ban|dung khong|khong vay|khong a|hay xau))?|'
              rf'(?:{PERSON} )?(?:thay {ME} (?:the nao|ra sao|sao)|nghi sao ve {ME})'),
    'romance': (rf'(?:{PERSON} )?(?:co (?:nguoi yeu|ny|ban trai|ban gai|vo|chong) (?:chua|{NO})|'
                rf'(?:co )?(?:yeu|thich|nho|ghet|thuong) (?:{ME}|{PERSON})(?: (?:{NO}|lam|qua))?|'
                rf'lam (?:nguoi yeu|ny)(?: cua)? {ME}(?: (?:di|nhe|duoc khong))?|cuoi {ME}|hen ho voi {ME})|'
                rf'{ME} (?:yeu|thich|nho|thuong) {PERSON}(?: lam| qua)?|tha thinh|i love you|love you'),
    'daily': (rf'(?:hom nay |dao nay )?(?:{PERSON} )?(?:da )?(?:an (?:com|sang|trua|toi|gi)|uong (?:nuoc|tra sua)|ngu|day) (?:chua|chua {PERSON})|'
              rf'(?:(?:hom nay|dao nay) )?(?:{PERSON} )?(?:dang lam gi|lam gi do|(?:co )?khoe {NO}|khoe chua|sao roi|the nao roi|'
              rf'hom nay the nao|dao nay the nao|dao nay sao|on {NO})|how are you|whats up|what is up'),
    'mood': (rf'(?:hom nay )?(?:{ME} )?(?:dang |rat |hoi )?(?:chan|buon|co don|met|doi bung|buon ngu|stress|'
             rf'ap luc|nan|that tinh|kho chiu|khong vui|khong on|buon ba)(?: qua| lam| that| xiu)?|'
             rf'{ME} (?:dang |rat |hoi )?doi(?: qua| lam| that)?|'
             rf'(?:{ME} )?(?:muon )?tam su(?: voi {PERSON})?|hu+hu+'),
    'fun': (rf'(?:{PERSON} )?(?:noi chuyen choi|tan gau|noi chuyen voi {ME}|ke (?:mot )?chuyen(?: cuoi)?|'
            rf'hat|hat mot bai|hat cho {ME} nghe|doc tho|lam tho|viet tho|choi game|choi do vui|choi noi tu|do vui)'),
    'laugh': r'(?:ha+|hi+|he+|ka+){2,}|(?:ha |hi |he |ka ){1,8}(?:ha|hi|he|ka)|kk+|lol|lmao|rofl|cuoi chet|cuoi xiu|troi oi|oi troi|vui qua|hanh phuc qua',
    'feedback': rf'(?:{PERSON} )?(?:cau )?(?:tra loi sai(?: roi)?|sai roi|sai qua|khong dung|khong dung y|do qua|te qua|xam qua|nham nhi|ngu qua|ngoc qua|ngao qua|chan the|khong hieu gi|tra loi lac de)|ghet {PERSON}|het cuu|bo tay',
    'sorry': rf'(?:(?:{ME} )?(?:xin loi|sorry)(?: {PERSON})?(?: (?:{ME} )?(?:nhan nham|go nham|hoi nham))?|(?:{ME} )?(?:nhan nham|go nham|hoi nham)(?: {PERSON})?)',
    'clock': r'may gio roi|(?:bay gio |hien tai |gio )(?:la )?may gio(?: roi)?|bay gio la luc nao|what time is it',
    'date': r'(?:hom nay|nay) (?:la )?(?:thu may|ngay may|ngay bao nhieu|ngay gi|ngay nao)|ngay may roi|what day is it today',
}
_RULES = {name: re.compile(rf'(?:{pattern}){END}') for name, pattern in _PATTERNS.items()}
_PREFIX = re.compile(rf'^(?:{HELLO}|{THANKS}|cho {ME} hoi|lam on|vui long) ')
_EMOJI = {'👋': 'hello', '🙏': 'thanks', '👍': 'ok', '👌': 'ok', '😊': 'laugh', '😄': 'laugh',
          '😂': 'laugh', '🤣': 'laugh', '❤️': 'thanks', '❤': 'thanks', '😢': 'mood', '😞': 'mood', '👎': 'feedback'}


def strip_greeting(text: str) -> str:
    """Remove polite openings before slot and intent parsing on mixed turns."""
    out = text
    for _ in range(2):
        nxt = _PREFIX.sub('', out, count=1).strip()
        if not nxt or nxt == out:
            break
        out = nxt
    return out


def classify(question: str) -> str | None:
    text = normalize(question)
    if not text:
        return _EMOJI.get(question.strip().rstrip('🏻🏼🏽🏾🏿'))
    # A long message is very unlikely to be just a greeting.
    if len(text) > 160:
        return None
    for _ in range(3):
        for name, rule in _RULES.items():
            if rule.fullmatch(text):
                return name
        core = _PREFIX.sub('', text, count=1)
        if not core or core == text:
            break
        text = core
    return None


_REPLIES = {
    'hello': 'Chào bạn! Mình là trợ lý hành trình của Dấu Chân Di Sản. Hôm nay bạn muốn khám phá nơi nào?',
    'bye': 'Hẹn gặp lại bạn! Chúc bạn có những chuyến đi thật vui.',
    'thanks': 'Không có gì đâu! Chúc bạn có một chuyến đi thật vui nhé.',
    'ok': 'Được nhé! Khi nào cần xem thêm thông tin hoặc chỉnh lịch, bạn cứ nhắn mình.',
    'praise': 'Cảm ơn bạn! Mình rất vui vì đã giúp được bạn.',
    'self': 'Mình chỉ thấy câu hỏi bạn gửi trong cuộc trò chuyện này thôi. Bạn muốn tìm hiểu di sản hay lập lịch trình nào?',
    'identity': 'Mình là trợ lý AI của Dấu Chân Di Sản. Mình có thể gợi ý điểm đến, tra cứu lịch sử, giờ mở cửa, giá vé và giúp bạn lên lịch trình.',
    'looks': 'Mình không nhìn thấy bạn qua tin nhắn nên không thể nhận xét ngoại hình. Nhưng nếu bạn thích chụp ảnh, mình có thể gợi ý vài điểm tham quan để bạn lên hình nhé!',
    'romance': 'Mình là trợ lý AI nên không có chuyện hẹn hò riêng. Nếu bạn đang tìm chỗ đi chơi cùng người thương, bạn muốn ghé khu vực nào?',
    'daily': 'Cảm ơn bạn đã hỏi thăm! Mình là trợ lý AI nên không có sinh hoạt như con người, nhưng luôn sẵn sàng cùng bạn khám phá di sản.',
    'mood': 'Mình đang nghe đây. Nếu bạn muốn đổi không khí, mình có thể gợi ý một nơi để đi dạo. Bạn muốn tìm ở khu vực nào?',
    'fun': 'Mình chuyên về di sản và du lịch. Bạn có muốn nghe câu chuyện về một di sản mà bạn yêu thích không?',
    'laugh': 'Thấy bạn vui, mình cũng vui lây! Bạn muốn khám phá nơi nào tiếp theo?',
    'feedback': 'Xin lỗi vì câu trả lời chưa đúng ý bạn. Bạn cho mình biết phần nào cần xem lại nhé. Mình chưa thay đổi lịch trình của bạn.',
    'sorry': 'Không sao đâu! Bạn cứ gửi lại câu hỏi khi sẵn sàng nhé.',
    'clock': 'Mình không có giờ địa phương của bạn. Bạn xem đồng hồ trên thiết bị nhé. Nếu cần tra giờ mở cửa, hãy cho mình biết tên di sản.',
}


def reply(tag: str, today: date) -> dict:
    if tag == 'date':
        weekday = ('thứ Hai', 'thứ Ba', 'thứ Tư', 'thứ Năm', 'thứ Sáu', 'thứ Bảy', 'Chủ nhật')[today.weekday()]
        answer = f'Hôm nay ở Việt Nam là {weekday}, ngày {today:%d/%m/%Y}.'
    else:
        answer = _REPLIES[tag]
    prompts = ['Tôi thích đi dạo phố nên đi đâu?', 'Gợi ý di sản', 'Cách check-in GPS'] if tag in {'hello', 'identity', 'looks', 'mood'} else []
    return {'answer': answer, 'suggestions': prompts, 'intent': 'XA_GIAO'}
