"""FleetPulse API entrypoint.

    uvicorn backend.app.main:app --port 8000

Serves the API, the control room at /app/ and (when built) the landing page at /.
"""
from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import PlainTextResponse, RedirectResponse
from fastapi.staticfiles import StaticFiles

from . import ROOT
from .config import settings
from .db import Base, engine
from .integrations import sandbox
from .routers import ai, api, automation, features, field, geo, integrations, lab, ops, quality
from .simulator import sim


@asynccontextmanager
async def lifespan(_: FastAPI):
    Base.metadata.create_all(engine)
    if settings.mode == "kafka":
        import asyncio
        from .kafka_bridge import bridge
        bridge.start_consumer(asyncio.get_running_loop(), lambda: sim.run_id)
    if settings.sim_autostart:
        sim.ensure_running()
    yield
    if settings.mode == "kafka":
        from .kafka_bridge import bridge
        bridge.close()
    if sim.task:
        sim.task.cancel()


app = FastAPI(title="FleetPulse API", version="0.1.0", lifespan=lifespan)
app.add_middleware(CORSMiddleware, allow_origins=["http://localhost:5173", "http://127.0.0.1:5173"],
                   allow_methods=["*"], allow_headers=["*"])
app.include_router(api.router)
app.include_router(features.router)
app.include_router(ai.router)
app.include_router(automation.router)
app.include_router(integrations.router)
app.include_router(sandbox.router)
app.include_router(lab.router)
app.include_router(field.router)
app.include_router(quality.router)
app.include_router(ops.router)
app.include_router(geo.router)
app.add_api_route("/metrics", integrations.prometheus, include_in_schema=False, response_class=PlainTextResponse)  # Prometheus scrape path

app.mount("/app", StaticFiles(directory=ROOT / "frontend", html=True), name="control-room")

_landing = ROOT / "landing" / "dist"
if _landing.exists():
    app.mount("/", StaticFiles(directory=_landing, html=True), name="landing")
else:
    @app.get("/", include_in_schema=False)
    def _root():
        return RedirectResponse("/app/")
