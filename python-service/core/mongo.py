"""Single Mongo client shared by routers."""

from pymongo import MongoClient

from .config import MONGO_DB, MONGO_URI

_client: MongoClient | None = None


def mongo():
    global _client
    if _client is None:
        _client = MongoClient(MONGO_URI)
    return _client[MONGO_DB]
