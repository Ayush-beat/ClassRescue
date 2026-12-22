from sqlalchemy import create_engine, inspect, text
from sqlalchemy.orm import sessionmaker, declarative_base

from .config import settings

connect_args = {}
if settings.DATABASE_URL.startswith("sqlite"):
    connect_args["check_same_thread"] = False

engine = create_engine(
    settings.DATABASE_URL,
    connect_args=connect_args,
    future=True,
)
SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine, future=True)
Base = declarative_base()


def ensure_schema_migrations(target_engine=engine) -> None:
    """
    Non-destructive idempotent schema migrations for existing SQLite databases.
    Preserves all existing timetable entries, modifications, history, and notifications.
    """
    inspector = inspect(target_engine)
    existing_tables = set(inspector.get_table_names())

    migrations: dict[str, list[tuple[str, str]]] = {
        "faculty": [
            ("eligible_subjects_json", "TEXT NOT NULL DEFAULT '[]'"),
            ("availability_status", "VARCHAR(25) NOT NULL DEFAULT 'active'"),
            ("status_note", "VARCHAR(240)"),
        ],
        "rooms": [
            ("room_subtype", "VARCHAR(60)"),
            ("equipment_status", "VARCHAR(30) NOT NULL DEFAULT 'operational'"),
            ("equipment_notes", "VARCHAR(300)"),
            ("availability_status", "VARCHAR(25) NOT NULL DEFAULT 'active'"),
            ("status_note", "VARCHAR(240)"),
        ],
        "resource_availability": [
            ("entry_type", "VARCHAR(20) NOT NULL DEFAULT 'free'"),
        ],
    }

    with target_engine.begin() as conn:
        for table_name, columns in migrations.items():
            if table_name not in existing_tables:
                continue
            existing_cols = {col["name"] for col in inspector.get_columns(table_name)}
            for col_name, col_def in columns:
                if col_name not in existing_cols:
                    conn.execute(
                        text(f"ALTER TABLE {table_name} ADD COLUMN {col_name} {col_def}")
                    )


def get_db():
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()
