from fastapi import FastAPI
from pydantic import BaseModel
from typing import List, Optional
from collections import Counter

app = FastAPI(title="StreamSphere Analytics & Recommendation Service", version="1.0.0")


class WatchItem(BaseModel):
    content_id: str
    genre: str
    watched_seconds: int = 0
    completed: bool = False


class ContentItem(BaseModel):
    id: str
    title: str
    genre: str
    tier: str = "free"
    rating: float = 4.0
    views: int = 0


class RecommendRequest(BaseModel):
    user_id: str
    watch_history: List[WatchItem] = []
    catalog: List[ContentItem] = []
    limit: int = 6


@app.get("/health")
def health():
    return {"status": "ok", "service": "streamsphere-python-analytics"}


@app.post("/recommendations")
def recommend(req: RecommendRequest):
    watched_ids = {w.content_id for w in req.watch_history}
    genre_scores = Counter()
    for w in req.watch_history:
        weight = 2 if w.completed else 1
        genre_scores[w.genre.lower()] += weight

    # Safe fallback for new users with no watch history
    if not genre_scores:
        ranked = sorted(req.catalog, key=lambda c: (c.rating, c.views), reverse=True)
        return {
            "user_id": req.user_id,
            "strategy": "popularity_fallback",
            "items": ranked[: req.limit],
        }

    def score(item: ContentItem):
        g_score = genre_scores.get(item.genre.lower(), 0) * 10
        unseen_bonus = 5 if item.id not in watched_ids else 0
        return g_score + unseen_bonus + item.rating + (item.views / 1000.0)

    ranked = sorted(req.catalog, key=score, reverse=True)
    return {
        "user_id": req.user_id,
        "strategy": "personalized_genre_affinity",
        "top_genres": [g for g, _ in genre_scores.most_common(3)],
        "items": ranked[: req.limit],
    }


@app.post("/validate-media")
def validate_media(filename: str, size_mb: float, duration_sec: Optional[int] = 120):
    allowed = (".mp4", ".mkv", ".mov", ".webm")
    ext_ok = filename.lower().endswith(allowed)
    size_ok = 0 < size_mb <= 5120
    return {
        "filename": filename,
        "valid": ext_ok and size_ok,
        "checks": {
            "extension_supported": ext_ok,
            "size_within_limit_5gb": size_ok,
            "estimated_renditions": ["1080p", "720p", "480p"] if (ext_ok and size_ok) else [],
            "duration_sec": duration_sec,
        },
    }
