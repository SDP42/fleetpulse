# FleetPulse processor — Condense custom transform image
FROM python:3.12-slim
WORKDIR /app
COPY requirements.txt .
COPY vendor/ vendor/
# Offline install from the vendored official wheel (sha256-pinned in vendor/README.md): build servers may not reach PyPI.
RUN pip install --no-cache-dir --no-index --find-links vendor/ -r requirements.txt
COPY fleetpulse_processor/ fleetpulse_processor/
COPY main.py .
# Kafka settings and TOPIC_PREFIX are injected as environment variables by Condense; no secrets in the image.
USER 1000
CMD ["python", "-u", "main.py"]
