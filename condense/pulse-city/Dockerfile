# pulse-city — second Condense custom transform image
FROM python:3.12-slim
WORKDIR /app
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt
COPY pulse_city/ pulse_city/
COPY main.py .
# Kafka settings and TOPIC_PREFIX are injected as environment variables by Condense; no secrets in the image.
USER 1000
CMD ["python", "-u", "main.py"]
