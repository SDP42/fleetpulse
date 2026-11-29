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
from . import clones
from .routers import ai, api, automation, cases, city, command, features, field, geo, integrations, lab, ops, quality, streamops, warroom
from .simulator import sim


@asynccontextmanager
async def lifespan(_: FastAPI):
    Base.metadata.create_all(engine)
    if settings.mode == "kafka":
        import asyncio
        from .kafka_bridge import bridge
        bridge.start_consumer(asyncio.get_running_loop(), lambda: sim.run_id)
        clones.start_consumers(asyncio.get_running_loop(), lambda: sim.run_id)
    if settings.sim_autostart:
        sim.ensure_running()
    import asyncio as _aio
    from . import stream_ops
    ops_task = _aio.create_task(stream_ops.ticker(lambda: sim.run_id))  # fleetpulse-quality / -notary time-driven outputs
    yield
    ops_task.cancel()
    if settings.mode == "kafka":
        from .kafka_bridge import bridge
        bridge.close()
        clones.stop_consumers()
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
app.include_router(command.router)
app.include_router(cases.router)
app.include_router(city.router)
app.include_router(warroom.router)
app.include_router(clones.router)
app.include_router(streamops.router)
app.add_api_route("/metrics", integrations.prometheus, include_in_schema=False, response_class=PlainTextResponse)  # Prometheus scrape path

# The legacy image-based control room (frontend/) is retired: /app now points at the live persona apps.
# Dev: the Vite server on :5173 serves them (FP_UI_URL). Prod: `npm run build` in landing/ and they are served here.
_landing = ROOT / "landing" / "dist"


@app.get("/app", include_in_schema=False)
@app.get("/app/{_rest:path}", include_in_schema=False)
def _legacy_app(_rest: str = ""):
    return RedirectResponse(settings.ui_url if not _landing.exists() else "/command")


class _SPA(StaticFiles):
    """Static files with index.html fallback so deep links like /command or /driver work after a refresh."""

    async def get_response(self, path, scope):
        try:
            return await super().get_response(path, scope)
        except Exception:
            return await super().get_response("index.html", scope)


if _landing.exists():
    app.mount("/", _SPA(directory=_landing, html=True), name="apps")
else:
    @app.get("/", include_in_schema=False)
    def _root():
        return RedirectResponse(settings.ui_url)
