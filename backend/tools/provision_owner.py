"""Provision one verified Supabase account into the existing B4 admin role."""
import argparse
import os
from uuid import UUID

import psycopg


def provision(connection, owner_id, email, *, revoke=False):
    if revoke:
        connection.execute(
            "update public.b4_memberships set is_admin=false, updated_at=now() where user_id=%s and is_admin",
            (owner_id,),
        )
        return
    confirmed = connection.execute(
        """select id from auth.users
           where id=%s and lower(email)=lower(%s) and email_confirmed_at is not null and not is_anonymous
           for share""",
        (owner_id, email),
    ).fetchone()
    if confirmed is None:
        raise ValueError("The UUID and email must belong to the same confirmed Supabase user")
    membership = connection.execute(
        """insert into public.b4_memberships as membership (user_id, is_admin)
           values (%s, true) on conflict (user_id) do update
           set is_admin=true, updated_at=case when membership.is_admin then membership.updated_at else now() end
           where membership.account_status='ACTIVE' returning user_id""",
        (owner_id,),
    ).fetchone()
    if membership is None:
        raise ValueError("The account is suspended or disabled")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--user-id", type=UUID, required=True)
    action = parser.add_mutually_exclusive_group(required=True)
    action.add_argument("--email", help="Confirmed address shown on the selected Supabase user")
    action.add_argument("--revoke", action="store_true", help="Revoke this UUID's B4 administrator access")
    args = parser.parse_args()
    dsn = os.getenv("DESCHART_B6_PROVISION_DSN", "").strip()
    if not dsn:
        parser.error("Set DESCHART_B6_PROVISION_DSN using the secured operator database connection")
    try:
        with psycopg.connect(dsn, sslmode="verify-full", connect_timeout=5) as connection:
            connection.execute("set local statement_timeout = '5s'")
            provision(connection, args.user_id, args.email, revoke=args.revoke)
    except ValueError as exc:
        parser.error(str(exc))
    except psycopg.Error:
        parser.error("Owner provisioning failed. Verify the operator role, TLS, and B4 migrations")
    print("Owner grant removed" if args.revoke else "Verified account provisioned")


if __name__ == "__main__":
    main()
