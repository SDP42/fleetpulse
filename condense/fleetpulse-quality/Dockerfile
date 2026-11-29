# fleetpulse-quality: Condense custom transform image
FROM python:3.12-slim
WORKDIR /app
COPY requirements.txt .
COPY vendor/ vendor/
# Offline install from the vendored official wheel (sha256-pinned in vendor/README.md): build servers may not reach PyPI.
RUN pip install --no-cache-dir --no-index --find-links vendor/ -r requirements.txt
COPY fleetpulse_quality/ fleetpulse_quality/
COPY main.py .
COPY topology.json .
# Kafka settings and TOPIC_PREFIX are environment variables on the Condense application; no secrets in the image.
USER 1000
CMD ["python", "-u", "main.py"]
