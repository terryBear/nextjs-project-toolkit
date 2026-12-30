import os


def open_database():
    uri = os.environ.get("MONGODB_URI")
    if not uri:
        raise RuntimeError("Set MONGODB_URI for the runtime")
    from pymongo import MongoClient

    return MongoClient(uri, serverSelectionTimeoutMS=10000)
