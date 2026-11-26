"""Record metadata for a validated operator-supplied snapshot in a backend transaction."""
import argparse
import os

import psycopg

from app.market_data.provider import configured_provider
from app.persistence.snapshots import record


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("ticker")
    args = parser.parse_args()
    provider = configured_provider()
    if provider is None:
        parser.error("Configure DESCHART_PROVIDER and DESCHART_HISTORY_DIR")
    snapshot = provider.history(args.ticker)
    with psycopg.connect(os.environ["DESCHART_DATABASE_URL"], connect_timeout=5) as connection:
        connection.execute("set local role deschart_market_writer")
        snapshot_id = record(connection, snapshot)
    print(snapshot_id)


if __name__ == "__main__":
    main()
