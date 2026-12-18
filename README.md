# Dấu Chân Di Sản

Website khám phá di sản Việt Nam, tham gia trải nghiệm địa phương, check-in, viết sổ tay và lập hành trình. Bản nâng cấp dùng React + TypeScript, ASP.NET Core 10, SQL Server và mô hình phân loại câu hỏi tiếng Việt chạy trên máy chủ.

- [Các chức năng và file mã nguồn đã thay đổi](NANG_CAP.md)
- [Quy trình huấn luyện Machine Learning và kết quả](HUAN_LUYEN_AI.md)
- [Kịch bản demo và kiểm thử](KIEM_THU.md)

## Chạy bản demo trên Windows

Dùng SQL Server 2022 hoặc mới hơn, .NET SDK 10, Node.js 24 và Python 3.11 hoặc 3.12. Các lệnh dưới đây dùng PowerShell và bắt đầu từ thư mục chứa README.

1. Sao lưu dữ liệu cần giữ, dừng ứng dụng và kiểm tra đúng instance SQL Server. Trong SSMS, mở **New Query** và chạy **toàn bộ** [DauChanDiSan.sql](DauChanDiSan.sql) một lần, giữ `DECLARE @ResetDatabase bit = 0;`. Không cần file SQL khác.

   | Trạng thái `DauChanDiSan` | Hành vi mặc định (`0`) |
   | --- | --- |
   | Chưa tồn tại | Tạo database, cấu trúc và dữ liệu mẫu, sau đó nâng cấp tới 1.6.0. |
   | Bản 1.4.0 đầy đủ danh bạ dịch vụ (bao gồm các bản Git `b992b24` và `d43e753`) | Nâng cấp trong một giao dịch, không tạo lại tài khoản và hành trình gốc. Bổ sung tính năng, chuẩn hóa nhãn mẫu, điền giá vé còn trống và thêm bảng xếp hạng minh họa riêng. |
   | Đã ở 1.5.0 | Nâng lên 1.6.0: chỉ bổ sung 5 bảng `AiFAQ`, `AiNguonAn`, `AiPhanHoi`, `AiThongKe`, `AiLuotHoi` cùng ràng buộc và chỉ mục. Giữ nguyên dữ liệu và hội thoại cũ. |
   | Đã ở 1.6.0 | Kiểm tra cấu trúc, không chạy lại phần nâng cấp. |
   | Cấu trúc gốc không được hỗ trợ hoặc phiên bản lạ | Dừng và báo lỗi. Kiểm tra lỗi đầu tiên, không bật reset để xử lý lỗi nâng cấp. |

   Kiểm tra kết quả bằng `SELECT * FROM DauChanDiSan.dbo.PhienBanCSDL ORDER BY CaiDatLucUtc DESC;`. Mốc `1.6.0` chỉ được ghi khi bước nâng cấp thành công. Nếu dùng dòng lệnh, chạy `sqlcmd -S localhost -E -b -I -f 65001 -i DauChanDiSan.sql` từ thư mục dự án để dừng khi gặp lỗi.

   **Chỉ khi muốn xóa và cài lại:** đổi `@ResetDatabase` thành `1` trong bản chạy cục bộ. Thao tác này ngắt kết nối, hủy giao dịch đang mở và **xóa toàn bộ database `DauChanDiSan`**, kể cả tài khoản, phân quyền và lịch sử trong SQL. Không thể hoàn tác việc xóa bằng giao dịch nâng cấp. Sao lưu trước và đổi lại `0` ngay sau khi dùng.

2. Cấu hình và mở backend trong terminal thứ nhất.

```powershell
cd backend/DauChanDiSan.Api
py -3.11 -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r HuanLuyen/requirements.txt
dotnet user-secrets set "LocalAI:PythonExe" (Resolve-Path .\.venv\Scripts\python.exe).Path
dotnet user-secrets set "ConnectionStrings:DauChanDiSan" "Server=localhost;Database=DauChanDiSan;Trusted_Connection=True;TrustServerCertificate=True"
$demoKey = [guid]::NewGuid().ToString("N")
dotnet user-secrets set "DevAuth:Key" $demoKey
Write-Host "Khóa demo trên máy này: $demoKey"
dotnet run --launch-profile https
```

Thay `localhost` bằng tên instance của bạn, ví dụ `.\SQLEXPRESS`. Mở `http://localhost:5080/api/health` để kiểm tra SQL và `http://localhost:5080/api/ai/trang-thai` để kiểm tra sự hiện diện của mô hình. Kiểm tra thực thi Python bằng cách gửi một câu hỏi trong chat.

Để bật dịch vụ AI Python nâng cấp (`ai-service/`, mô hình `dcds-vi-v3`, hoạch định hành trình đa bước và quản trị `/quan-tri/ai`), xem hướng dẫn trong [ai-service/README.md](ai-service/README.md) và bật `LocalAI:UseService = true`. Khi tắt, hệ thống dùng lại chế độ cục bộ cũ (`HuanLuyen/`).

3. Mở frontend trong terminal thứ hai.

```powershell
cd frontend
npm ci
npm run dev
```

Mở `http://localhost:5173` → **Đăng nhập** → **Tài khoản dùng thử local** → chọn vai trò → nhập khóa vừa tạo. Có thể demo bằng tài khoản quản trị, kiểm duyệt, đối tác và thành viên. Với check-in thành công, trình duyệt phải được cấp quyền vị trí và tọa độ phải nằm trong bán kính của di sản.

## Dùng đăng nhập Firebase và OTP thật

Sao chép `frontend/.env.example` thành `frontend/.env.local`. Điền bốn giá trị Firebase Web App của nhóm. Trong Firebase Authentication bật Email/Password và Google, đồng thời khai báo tên miền của website. Đặt `GOOGLE_APPLICATION_CREDENTIALS` trỏ tới JSON service account trên máy chạy API. Cấu hình ProjectId phải trùng giữa hai phía. Đối với đăng ký mới, cấu hình thêm SMTP.

```powershell
# Trong backend/DauChanDiSan.Api
$env:GOOGLE_APPLICATION_CREDENTIALS = "D:\Secrets\firebase-admin.json"
dotnet user-secrets set "Firebase:ProjectId" "<project-id>"
dotnet user-secrets set "Registration:Smtp:Host" "<smtp-host>"
dotnet user-secrets set "Registration:Smtp:Port" "587"
dotnet user-secrets set "Registration:Smtp:User" "<smtp-user>"
dotnet user-secrets set "Registration:Smtp:Password" "<smtp-password>"
dotnet user-secrets set "Registration:Smtp:From" "<email-gui>"
dotnet user-secrets set "Registration:OtpSecret" ([guid]::NewGuid().ToString("N"))
```

Khởi động lại API và Vite sau khi thay cấu hình. Media mặc định lưu ngoài wwwroot, trong `App_Data/uploads`. Để dùng Firebase Storage, cấu hình `Storage:Provider=Firebase` và `Firebase:StorageBucket` của nhóm. Bản đồ hành trình dùng Leaflet. Các ô bản đồ có thể cần mạng.

## Build và đóng gói lại

Trong `frontend`, chạy `npm run lint` và `npm run build`. Sao chép **nội dung** `dist` vào `backend/DauChanDiSan.Api/wwwroot`, sau đó chạy `dotnet publish -c Release` từ thư mục API. ZIP này có sẵn giao diện đã build. Để đăng nhập Firebase trên bản build, điền cấu hình web trước khi build lại. Chế độ chọn tài khoản demo chỉ hiện khi chạy Vite ở môi trường phát triển.

Máy chạy bản publish cũng cần Python và các thư viện trong `HuanLuyen/requirements.txt`. Trỏ `LocalAI__PythonExe` tới Python trên máy đó.

## Chạy toàn bộ hệ thống bằng Docker Compose (Linux containers)

Kiến trúc gồm 4 dịch vụ chạy trên Linux containers và 1 job khởi tạo CSDL:
- `frontend`: React build tĩnh (`oxlint` + `tsc -b` + `vite build`) phục vụ qua Nginx, proxy `/api/` vào backend (chỉ mở cổng web).
- `backend`: ASP.NET Core 10 (người dùng non-root `app`, cổng nội bộ `8080`, lưu media riêng tư trong volume `uploads`, gắn khóa Firebase Admin SDK qua Docker secret chỉ đọc).
- `ai`: Python 3.12 FastAPI + `scikit-learn` (`dcds-vi-v3`, người dùng non-root `appuser`, mạng nội bộ không ra Internet, xác thực bằng `X-AI-Key`).
- `db` + `db-init`: SQL Server 2022 (volume `sql-data`) tự chạy [DauChanDiSan.sql](DauChanDiSan.sql) không xóa dữ liệu (`@ResetDatabase = 0`) tới mốc `1.6.0` và cấp tài khoản ứng dụng tối thiểu quyền `dcds_api`.

### Khởi chạy thực tế / chuẩn bị triển khai

1. Sao chép [.env.example](.env.example) thành `.env` (hoặc chạy `.\docker\setup.ps1 -CredentialFile "D:\Secrets\<firebase-adminsdk>.json"` để tự sinh mật khẩu mạnh và khớp `VITE_FIREBASE_*` từ `frontend/.env`). File `.env` và JSON Firebase nằm ngoài Git và không được đóng gói vào Docker image.
2. Khi triển khai trên máy chủ (ví dụ AWS EC2) cần nhận kết nối trực tiếp từ Load Balancer/ngoài máy chủ, đặt `WEB_BIND=0.0.0.0` và điều chỉnh `MSSQL_MEMORY_LIMIT_MB` phù hợp RAM máy.
3. Chạy hệ thống:

```powershell
docker compose up -d --build
```

Kiểm tra nhanh tại `http://127.0.0.1/api/health` (`{"status":"ok"}`) và `http://127.0.0.1/api/ai/trang-thai` (`cheDo: "PYTHON"`, `moHinh: "dcds-vi-v3"`).

### Chạy kiểm thử tự động tách biệt bằng Firebase Auth Emulator

```powershell
.\docker\setup.ps1 -Sandbox
docker compose -p dcds-test --env-file .env.test -f docker-compose.yml -f docker-compose.test.yml up -d --build --wait
node docker/tests/run.mjs full
docker compose -p dcds-test --env-file .env.test -f docker-compose.yml -f docker-compose.test.yml down -v
```

## Thành viên

| STT | Họ và tên | Mã sinh viên | Lớp học phần |
| :---: | --- | --- | --- |
| 01 | **Lê Đình Danh** | `2415053122308` | `126LTWNC01` |
| 02 | **Ngô Thanh Nguyên** | `2415053122330` | `126LTWNC01` |
| 03 | **Nguyễn Hữu Tú** | `2415053122346` | `126LTWNC01` |
| 04 | **Phan Mạnh Tùng** | `2415053122347` | `126LTWNC01` |
| 05 | **Đoàn Ngọc Tường** | `2415053122348` | `126LTWNC01` |
