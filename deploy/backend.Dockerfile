FROM python:3.12-slim
ENV PYTHONUNBUFFERED=1 PYTHONDONTWRITEBYTECODE=1
WORKDIR /app
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt
RUN useradd --uid 1000 app && mkdir data && chown app data
COPY backend backend
USER app
CMD ["uvicorn", "backend.api:app", "--host", "0.0.0.0", "--port", "8000"]
