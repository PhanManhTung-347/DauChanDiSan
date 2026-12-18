"""Local navigation help for routes registered in frontend/src/App.tsx."""

from .search import has


_TOPICS = (
    ('dang ky doi tac|lam doi tac', 'Đăng nhập, mở /dang-ky-doi-tac và điền hồ sơ đăng ký đối tác.', 'Cách đăng nhập?'),
    ('dang xuat', 'Mở menu tài khoản ở đầu trang và chọn “Đăng xuất”.', 'Cách đăng nhập?'),
    ('huy ve|huy don|huy yeu cau|huy dat cho', 'Đăng nhập, mở Vé trải nghiệm (/yeu-cau-tham-gia). Nếu vé còn cho phép hủy, chọn “Hủy yêu cầu” rồi “Xác nhận hủy”. Không thể tự hủy khi suất đã bắt đầu.', 'Cách đặt chỗ trải nghiệm?'),
    ('dang ky|tao tai khoan|dang nhap', 'Tạo tài khoản tại /dang-ky hoặc đăng nhập tại /dang-nhap. Mở /tai-khoan để xem hồ sơ.', 'Cách lưu hành trình?'),
    ('dong gop|gui tu lieu|kiem duyet', 'Đăng nhập, mở Đóng góp di sản (/dong-gop), chọn di sản và gửi thông tin để chờ duyệt. Xem trạng thái tại cùng trang.', 'Cách tìm di sản?'),
    ('so tay|nhat ky|ghi chep', 'Đăng nhập và mở Sổ tay (/so-tay). Chọn hành trình để thêm ghi chú hoặc ảnh; bạn có thể gắn ghi chép với lần check-in.', 'Check-in như thế nào?'),
    ('bang xep hang', 'Mở Bảng xếp hạng (/bang-xep-hang). Để xem thử thách, vào /nhiem-vu.', 'Cách tham gia thử thách?'),
    ('thu thach|huy hieu|nhiem vu|tich diem', 'Mở Thử thách di sản (/nhiem-vu), chọn “Cách tham gia” để xem hướng dẫn hoặc “Chọn thử thách” để xem từng yêu cầu.', 'Xem bảng xếp hạng ở đâu?'),
    ('check in|checkin|ghi dau|gps|vi tri', 'Đăng nhập và mở /check-in. Chọn di sản, cho phép trình duyệt lấy vị trí rồi kiểm tra bán kính trước khi xác nhận check-in. Nếu ở ngoài bán kính, hãy đến gần di sản và lấy lại GPS.', 'Sổ tay ở đâu?'),
    ('ho chieu|ho so|tai khoan', 'Đăng nhập rồi mở /tai-khoan để xem hồ sơ hoặc /ho-chieu để xem Hộ chiếu di sản.', 'Cách tham gia thử thách?'),
    ('doi tac', 'Nếu đã có quyền đối tác, mở /doi-tac. Để đăng ký, mở /dang-ky-doi-tac sau khi đăng nhập.', 'Đăng ký đối tác thế nào?'),
    ('hanh trinh|lich trinh|de xuat|chuyen di|tro ly', 'Đăng nhập, mở /tro-ly và nhập điểm đến, số ngày, số người và ngân sách. Xem lại đề xuất và ngày khởi hành trước khi chọn “Lưu vào hành trình”. Quản lý chuyến đi tại /hanh-trinh.', 'Sổ tay ở đâu?'),
    ('yeu thich|da luu|luu di san', 'Đăng nhập, mở Đã lưu (/yeu-thich) để xem danh sách yêu thích của bạn.', 'Cách lưu hành trình?'),
    ('luu tru|an uong|khach san|homestay|quan an', 'Mở Lưu trú & Ăn uống (/luu-tru-an-uong), chọn dịch vụ để xem thông tin chi tiết.', 'Cách tìm di sản?'),
    ('ve|dat cho|trai nghiem|yeu cau tham gia', 'Đăng nhập, mở /trai-nghiem, chọn trải nghiệm, khung giờ và số người rồi bấm “Gửi yêu cầu đặt chỗ”. Theo dõi trạng thái ở Vé trải nghiệm (/yeu-cau-tham-gia). Gửi yêu cầu không phải là xác nhận chỗ.', 'Cách lưu hành trình?'),
    ('kham pha|tra cuu|tim di san|tim di tich', 'Mở Khám phá (/kham-pha), tìm tên di sản và chọn kết quả để đọc thông tin chi tiết.', 'Cách gửi đóng góp?'),
)


def website(q: str) -> tuple[str, list[str], str]:
    for pattern, answer, next_question in _TOPICS:
        if has(q, pattern):
            return answer, [next_question], 'OK'
    return ('Bạn cần hướng dẫn phần nào trên Dấu Chân Di Sản?',
            ['Check-in ở đâu?', 'Cách lưu hành trình?', 'Gửi đóng góp thế nào?'], 'HOI_LAI')
