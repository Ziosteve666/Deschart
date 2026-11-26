"""Verify the B3 PostgreSQL runtime login without persisting test data."""
import os

from app.b3.database import verify_database


def main():
    dsn = os.getenv("DESCHART_B3_DATABASE_URL") or os.getenv("DESCHART_DATABASE_URL")
    if not dsn:
        raise SystemExit("Set DESCHART_B3_DATABASE_URL in the runtime secret store")
    try:
        verify_database(dsn)
    except RuntimeError as exc:
        raise SystemExit(str(exc)) from None
    print("TLS, dedicated role, and B3 snapshot permissions verified. Probe rolled back.")


if __name__ == "__main__":
    main()
