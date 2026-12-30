import os


def open_database():
    url = os.environ.get("DATABASE_URL")
    if not url:
        raise RuntimeError("Set DATABASE_URL for the runtime")
    import psycopg

    return psycopg.connect(url, connect_timeout=10)
