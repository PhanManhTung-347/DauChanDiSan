# Dấu Chân Di Sản

Website khám phá di sản Việt Nam, tham gia trải nghiệm địa phương, check-in, viết sổ tay và lập hành trình. Bản nâng cấp dùng React + TypeScript, ASP.NET Core 10, SQL Server và mô hình phân loại câu hỏi tiếng Việt chạy trên máy chủ.

- [Các chức năng và file mã nguồn đã thay đổi](NANG_CAP.md)
- [Quy trình huấn luyện Machine Learning và kết quả](HUAN_LUYEN_AI.md)
- [Kịch bản demo và kiểm thử](KIEM_THU.md)

## Chạy bản demo trên Windows

Dùng SQL Server 2022 hoặc mới hơn, .NET SDK 10, Node.js 24 và Python 3.11 hoặc 3.12. Các lệnh dưới đây dùng PowerShell và bắt đầu từ thư mục chứa README.

1. **Cảnh báo: chạy `DauChanDiSan.sql` sẽ xóa toàn bộ database `DauChanDiSan` nếu đã tồn tại**, ngắt các kết nối và hủy giao dịch chưa hoàn tất. Hãy sao lưu dữ liệu cần giữ, kiểm tra đúng instance và dừng ứng dụng trước khi chạy. Trong SSMS, mở New Query và chạy toàn bộ file này để tạo lại database, cấu trúc và dữ liệu mẫu. Không cần chạy thêm file SQL nào.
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

Máy chạy bản publish cũng cần Python và các thư viện trong `HuanLuyen/requirements.txt`. Trỏ `LocalAI__PythonExe` tới Python trên máy đó. Dockerfile gốc là Windows .NET runtime, cần bổ sung Python riêng nếu triển khai bằng container.

## Thành viên

| STT | Họ và tên | Mã sinh viên | Lớp học phần |
| :---: | --- | --- | --- |
| 01 | **Lê Đình Danh** | `2415053122308` | `126LTWNC01` |
| 02 | **Ngô Thanh Nguyên** | `2415053122330` | `126LTWNC01` |
| 03 | **Nguyễn Hữu Tú** | `2415053122346` | `126LTWNC01` |
| 04 | **Phan Mạnh Tùng** | `2415053122347` | `126LTWNC01` |
| 05 | **Đoàn Ngọc Tường** | `2415053122348` | `126LTWNC01` |
