# One-command FleetPulse. `make demo` = install, test, then run backend (:8000) + persona apps (:5173).
PY ?= python3
VENV = .venv
BIN = $(VENV)/bin

.PHONY: setup test demo backend frontend smoke condense-check
setup:
	test -d $(VENV) || $(PY) -m venv $(VENV)
	$(BIN)/pip install -q -r backend/requirements.txt
	npm --prefix landing install --silent
	test -f .env || cp .env.example .env   # FP_MODE=local works with no Kafka credentials

test:
	$(BIN)/pytest -q tests
	npm --prefix landing run build

backend:
	$(BIN)/uvicorn backend.app.main:app --port 8000

frontend:
	npm --prefix landing run dev

demo: setup test
	@echo "Open http://localhost:5173/hub  (Ctrl+C stops both)"
	$(MAKE) -j2 backend frontend

smoke:
	bash scripts/smoke.sh

condense-check:  ## connector budget (≤10), topics, vendored wheels; --plan prints the deploy order
	python3 scripts/condense_check.py --plan
