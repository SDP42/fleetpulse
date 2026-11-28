"""WebSocket fan-out with a monotonic change cursor and a bounded replay buffer."""
from __future__ import annotations

import asyncio
import json
from collections import deque
from typing import Any

from fastapi import WebSocket


class Hub:
    def __init__(self, keep: int = 2000) -> None:
        self.clients: set[WebSocket] = set()
        self.cursor = 0
        self.buffer: deque[dict[str, Any]] = deque(maxlen=keep)
        self.lock = asyncio.Lock()

    async def connect(self, ws: WebSocket, after: int | None) -> None:
        await ws.accept()
        self.clients.add(ws)
        oldest = self.buffer[0]["cursor"] if self.buffer else self.cursor + 1
        if after is not None and after + 1 < oldest:
            await ws.send_text(json.dumps({"type": "reset", "cursor": self.cursor}))  # gap → client re-snapshots
        else:
            for msg in list(self.buffer):
                if after is None or msg["cursor"] > after:
                    await ws.send_text(json.dumps(msg))

    def disconnect(self, ws: WebSocket) -> None:
        self.clients.discard(ws)

    async def publish(self, kind: str, data: dict[str, Any]) -> None:
        async with self.lock:
            self.cursor += 1
            msg = {"type": kind, "cursor": self.cursor, "data": data}
            self.buffer.append(msg)
            text = json.dumps(msg, default=str)
        dead = []
        for ws in list(self.clients):
            try:
                await ws.send_text(text)
            except Exception:
                dead.append(ws)
        for ws in dead:
            self.disconnect(ws)


hub = Hub()
