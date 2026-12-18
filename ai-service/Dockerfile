FROM python:3.12-slim

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PIP_NO_CACHE_DIR=1 \
    OPENBLAS_NUM_THREADS=1 \
    OMP_NUM_THREADS=1

WORKDIR /app

COPY requirements.txt ./
RUN pip install --no-cache-dir -r requirements.txt \
    && adduser --disabled-password --gecos "" --uid 10001 appuser

COPY app ./app
COPY training/intent_v2.joblib ./training/intent_v2.joblib
RUN chown -R appuser:appuser /app

USER appuser
EXPOSE 8191

HEALTHCHECK --interval=15s --timeout=5s --start-period=20s --retries=5 \
    CMD python -c "import os, urllib.request; req = urllib.request.Request('http://127.0.0.1:8191/health/ready', headers={'X-AI-Key': os.getenv('AI_INTERNAL_KEY', '')}); urllib.request.urlopen(req, timeout=3).read()"

CMD ["uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8191", "--no-access-log", "--limit-concurrency", "24"]
