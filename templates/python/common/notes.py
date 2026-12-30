"""Service boundary shared by jobs and request handlers."""


def note_body(value: object) -> str:
    if not isinstance(value, str) or not 1 <= len(value.strip()) <= 2000:
        raise ValueError("Expected a note of 1 to 2000 characters")
    return value.strip()
