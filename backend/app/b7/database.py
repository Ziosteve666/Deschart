"""Transactions using the private operations role and the existing TLS login."""
from contextlib import contextmanager
from datetime import datetime, timedelta, timezone
from threading import BoundedSemaphore

import psycopg
from fastapi import HTTPException
from fastapi.encoders import jsonable_encoder
from psycopg.rows import dict_row
from psycopg.types.json import Jsonb

from app.b4.accounts import Entitlement
from .payments import vip_period


class Operations:
    def __init__(self, dsn, owner_id=None):
        self.dsn = dsn
        self.owner_id = owner_id
        self.slots = BoundedSemaphore(6)

    @contextmanager
    def connection(self):
        if not self.slots.acquire(blocking=False):
            raise HTTPException(503, "Penyimpanan operasi sedang sibuk. Coba lagi sebentar.")
        try:
            with psycopg.connect(self.dsn, connect_timeout=5, sslmode="verify-full", row_factory=dict_row) as conn:
                conn.execute("set local role deschart_operations")
                conn.execute("set local search_path = deschart_operations, pg_catalog")
                conn.execute("set local statement_timeout = '8s'")
                conn.execute("set local lock_timeout = '6s'")
                yield conn
        except psycopg.Error:
            raise HTTPException(503, "Penyimpanan operasi DESCHART sementara tidak tersedia.") from None
        finally:
            self.slots.release()

    def verify_schema(self):
        with self.connection() as conn:
            row = conn.execute("""
                select (select paused from eod_control) is not null
                   and to_regclass('public.b7_chart_images') is not null as ready
                """).fetchone()
            if not row["ready"]:
                raise RuntimeError("B7 operations migration is required")

    def require_admin(self, conn, user):
        row = conn.execute(
            """select m.is_admin, m.account_status, d.email_confirmed_at
               from public.b4_memberships m join directory d on d.id=m.user_id where m.user_id=%s""",
            (user,),
        ).fetchone()
        if not row or not row["is_admin"] or row["account_status"] != "ACTIVE" or not row["email_confirmed_at"]:
            raise HTTPException(403, "Akses administrator diperlukan.")

    def member(self, conn, user, *, allow_inactive=False):
        if user == self.owner_id:
            raise HTTPException(409, "Akses pemilik dikelola melalui prosedur provisi.")
        account = conn.execute(
            "select email_confirmed_at from directory where id=%s", (user,),
        ).fetchone()
        if account is None:
            raise HTTPException(404, "Akun tidak ditemukan.")
        conn.execute("insert into public.b4_memberships (user_id) values (%s) on conflict do nothing", (user,))
        row = conn.execute(
            "select * from public.b4_memberships where user_id=%s", (user,),
        ).fetchone()
        if row["is_admin"]:
            raise HTTPException(409, "Akun administrator dilindungi.")
        row = conn.execute(
            "select * from public.b4_memberships where user_id=%s for update", (user,),
        ).fetchone()
        if row is None:
            raise HTTPException(409, "Akun administrator dilindungi.")
        if not allow_inactive and (row["account_status"] != "ACTIVE" or not account["email_confirmed_at"]):
            raise HTTPException(403, "Keanggotaan memerlukan akun aktif dengan email terverifikasi.")
        return row

    def directory(self, conn, query, state, offset):
        rows = conn.execute(
            """
            with users as (
                select d.id as user_id, d.email, d.created_at, d.email_confirmed_at is not null as confirmed,
                       coalesce(m.account_status, 'ACTIVE') as account_status,
                       coalesce(m.is_admin, false) as is_admin,
                       coalesce(d.id=%s and m.is_admin and d.email_confirmed_at is not null, false) as is_owner,
                       m.trial_started_at, m.trial_ends_at, m.vip_started_at, m.vip_ends_at
                from directory d left join public.b4_memberships m on m.user_id=d.id
                where position(lower(%s) in lower(d.email)) > 0 or position(lower(%s) in d.id::text) > 0 or %s=''
            ), states as (
                select *, case when account_status <> 'ACTIVE' then account_status
                    when is_owner then 'OWNER_ACTIVE'
                    when statement_timestamp() >= vip_started_at and statement_timestamp() < vip_ends_at then 'VIP_ACTIVE'
                    when statement_timestamp() >= trial_started_at and statement_timestamp() < trial_ends_at then 'TRIAL_ACTIVE'
                    when vip_ends_at <= statement_timestamp() then 'VIP_EXPIRED'
                    when trial_ends_at <= statement_timestamp() then 'TRIAL_EXPIRED' else 'FREE' end as state
                from users
            )
            select * from states where %s='' or state=%s order by created_at desc, user_id limit 51 offset %s
            """,
            (self.owner_id, query, query, query, state, state, offset),
        ).fetchall()
        return page(rows, offset)

    def change_member(self, conn, actor, user, action, reason, duration):
        old = self.member(conn, user, allow_inactive=action != "grant")
        if action == "grant":
            new = grant_vip(conn, user, old, duration)[0]
        elif action == "revoke":
            if not old["vip_ends_at"] or old["vip_ends_at"] <= datetime.now(timezone.utc):
                raise HTTPException(409, "Akun ini tidak memiliki VIP aktif.")
            now = datetime.now(timezone.utc)
            new = end_vip(conn, user, old, now)
            conn.execute(
                """insert into revocations (user_id,revoked_at) values (%s,%s)
                   on conflict (user_id) do update set revoked_at=excluded.revoked_at""", (user, now),
            )
        else:
            status = {"suspend": "SUSPENDED", "reactivate": "ACTIVE", "disable": "DISABLED"}[action]
            new = conn.execute(
                """update public.b4_memberships set account_status=%s,updated_at=now()
                   where user_id=%s returning *""", (status, user),
            ).fetchone()
        audit(conn, actor, f"membership.{action}", user, reason, old, new)
        entitlement = Entitlement.model_validate(new)
        return {**new, "state": entitlement.state}

    def summary(self, conn):
        counts = conn.execute(
            """select count(*) as registered,
                 count(*) filter (where coalesce(m.account_status,'ACTIVE')='ACTIVE'
                    and not coalesce(d.id=%s and m.is_admin and d.email_confirmed_at is not null,false)
                    and not coalesce(now() >= m.vip_started_at and now() < m.vip_ends_at,false)
                    and not coalesce(now() >= m.trial_started_at and now() < m.trial_ends_at,false)
                    and m.trial_started_at is null and m.vip_started_at is null) as free,
                 count(*) filter (where m.account_status='ACTIVE' and d.id is distinct from %s
                    and now() >= m.trial_started_at and now() < m.trial_ends_at
                    and not coalesce(now() >= m.vip_started_at and now() < m.vip_ends_at,false)) as trial,
                 count(*) filter (where m.account_status='ACTIVE' and d.id is distinct from %s
                    and now() >= m.vip_started_at and now() < m.vip_ends_at) as vip,
                 count(*) filter (where m.account_status='ACTIVE' and d.id is distinct from %s and
                    coalesce(case when now() >= m.vip_started_at and now() < m.vip_ends_at
                                  then m.vip_ends_at else m.trial_ends_at end
                    between now() and now()+interval '7 days',false)) as expiring_7d
               from directory d left join public.b4_memberships m on m.user_id=d.id""",
            (self.owner_id,) * 4,
        ).fetchone()
        payments = conn.execute(
            """select status, count(*) as total, coalesce(sum(gross) filter (where paid_at is not null),0) as settled_idr
               from orders group by status order by status""",
        ).fetchall()
        return {"members": counts, "payments": payments}


def page(rows, offset):
    return {"items": rows[:50], "next_offset": offset + 50 if len(rows) > 50 else None}


def audit(conn, actor, action, target, reason=None, before=None, after=None):
    conn.execute(
        "insert into audit (actor,action,target,reason,before_value,after_value) values (%s,%s,%s,%s,%s,%s)",
        (actor, action, str(target), reason, Jsonb(jsonable_encoder(before)) if before is not None else None,
         Jsonb(jsonable_encoder(after)) if after is not None else None),
    )


def grant_vip(conn, user, old, duration):
    now = datetime.now(timezone.utc)
    start, end, credit_from = vip_period(old, duration, now)
    row = conn.execute(
        """update public.b4_memberships set vip_started_at=%s,vip_ends_at=%s,updated_at=now()
           where user_id=%s returning *""", (start, end, user),
    ).fetchone()
    return row, credit_from, end


def end_vip(conn, user, old, end):
    return conn.execute(
        "update public.b4_memberships set vip_ends_at=%s,updated_at=now() where user_id=%s returning *",
        (max(end, old["vip_started_at"] + timedelta(microseconds=1)), user),
    ).fetchone()
