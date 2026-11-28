# Vendored dependency

`confluent_kafka-2.6.1-cp312-cp312-manylinux_2_28_x86_64.whl` — the official wheel from PyPI
(https://pypi.org/project/confluent-kafka/2.6.1/), Apache-2.0, bundles librdkafka.

sha256 `298aa323eb8507862ccfa619367667b41ab76ddf3657e8a45dafe4b270208257` (verified against PyPI's published digest).

Vendored so the Condense build server can install it without reaching PyPI (`pip install --no-index --find-links vendor/`).
