# Python AI Service (Dấu Chân Di Sản)

Dịch vụ FastAPI chạy cục bộ trên loopback hỗ trợ cổng trợ lý ASP.NET Core (`PythonAssistant`).

## Cài đặt môi trường

```powershell
uv venv ai-service/.venv --python 3.12
uv pip install --python ai-service/.venv/Scripts/python.exe -r ai-service/requirements.txt
```

## Huấn luyện và kiểm thử

Mô hình đã huấn luyện có sẵn trong `training/intent_v2.joblib`. Chỉ chạy `training.train` khi cần huấn luyện lại. Giữ thư mục `backend/DauChanDiSan.Api/HuanLuyen` vì tập huấn luyện có sử dụng dữ liệu gốc.

```powershell
Set-Location ai-service
.\.venv\Scripts\python.exe -m training.train
.\.venv\Scripts\python.exe -m pytest tests -q
Set-Location ..
```

## Chạy dịch vụ cục bộ

```powershell
Set-Location ai-service
$env:AI_INTERNAL_KEY = "<khóa-nội-bộ>"
$env:OPENBLAS_NUM_THREADS = "1"
$env:OMP_NUM_THREADS = "1"
.\.venv\Scripts\python.exe -m uvicorn app.main:app --host 127.0.0.1 --port 8191 --no-access-log --limit-concurrency 24
```

Trên backend ASP.NET Core (`backend/DauChanDiSan.Api`), cấu hình tương ứng:

```powershell
dotnet user-secrets set "LocalAI:UseService" "true"
dotnet user-secrets set "LocalAI:ServiceUrl" "http://127.0.0.1:8191/"
dotnet user-secrets set "LocalAI:InternalKey" "<khóa-nội-bộ>"
```
