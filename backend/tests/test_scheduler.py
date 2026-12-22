import os
import sys
from pathlib import Path

# Ensure backend package is importable
BACKEND_DIR = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(BACKEND_DIR))

os.environ["DATABASE_URL"] = "sqlite:///:memory:"

from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker

from app.database import Base
from app.models import TimetableEntry
from app.scheduler import (
    apply_timetable_changes,
    generate_alternatives,
    load_engine_state,
    rollback_timetable_changes,
    validate_class_conflicts,
    validate_room_conflicts,
    validate_teacher_conflicts,
)
from app.schemas import ResolvedDisruption
from app.seed import seed_database


def make_db():
    engine = create_engine("sqlite:///:memory:", connect_args={"check_same_thread": False})
    Base.metadata.create_all(bind=engine)
    Session = sessionmaker(bind=engine)
    db = Session()
    seed_database(db)
    return db


def test_1_faculty_unavailable_after_11():
    db = make_db()
    entries, fac, rooms, avail, blocked = load_engine_state(db)
    dis = ResolvedDisruption(
        raw_message="Patil sir is on leave after 11.",
        resource_type="teacher",
        resource_name="Patil",
        start_time="11:00",
        end_time="13:00",
        scope="period",
        interpreted_summary="Patil unavailable 11:00–13:00",
    )
    affected, alts, rejected, no_sol = generate_alternatives(
        entries, fac, rooms, avail, blocked, dis
    )
    assert not no_sol
    assert len(affected) == 1
    assert affected[0]["class_name"] == "SY-B"
    assert affected[0]["subject"] == "DSA"
    assert affected[0]["start_time"] == "11:00"
    assert len(alts) >= 2
    best = alts[0]
    assert best.validation_passed is True
    ch = best.changes[0]
    assert ch.after_faculty in ("Deshmukh", "Joshi")
    assert ch.after_room == "302"
    assert ch.after_start_time == "11:00"
    # Deshmukh should rank first (lighter load: 0 other classes vs Joshi teaching 12-13)
    assert ch.after_faculty == "Deshmukh"
    # Kulkarni must appear in rejected candidates
    assert any("Kulkarni" in r.resource_or_slot for r in rejected)
    db.close()


def test_2_lab_2_down_today():
    db = make_db()
    entries, fac, rooms, avail, blocked = load_engine_state(db)
    dis = ResolvedDisruption(
        raw_message="Lab 2 PCs are down today.",
        resource_type="lab",
        resource_name="Lab 2",
        start_time="10:00",
        end_time="13:00",
        scope="today",
        interpreted_summary="Lab 2 unavailable 10:00–13:00",
    )
    affected, alts, rejected, no_sol = generate_alternatives(
        entries, fac, rooms, avail, blocked, dis
    )
    assert not no_sol
    assert len(affected) == 1
    assert affected[0]["subject"] == "DBMS Lab"
    assert len(alts) >= 1
    best = alts[0]
    ch = best.changes[0]
    assert ch.after_start_time == "12:00"
    assert ch.after_end_time == "13:00"
    assert ch.after_room == "Lab 1"
    assert ch.after_faculty == "Kulkarni"
    assert best.validation_passed is True
    # Room 303 must be rejected because it's not a lab
    assert any("303" in r.resource_or_slot and "laboratory" in r.reason.lower() for r in rejected)
    db.close()


def test_4_room_302_unavailable_after_12():
    db = make_db()
    entries, fac, rooms, avail, blocked = load_engine_state(db)
    dis = ResolvedDisruption(
        raw_message="Room 302 is unavailable after 12.",
        resource_type="room",
        resource_name="302",
        start_time="12:00",
        end_time="13:00",
        scope="period",
        interpreted_summary="Room 302 unavailable 12:00–13:00",
    )
    affected, alts, rejected, no_sol = generate_alternatives(
        entries, fac, rooms, avail, blocked, dis
    )
    assert not no_sol
    assert len(affected) == 1
    assert affected[0]["class_name"] == "SY-B"
    assert affected[0]["subject"] == "Maths"
    best = alts[0]
    ch = best.changes[0]
    assert ch.after_room == "303"
    assert ch.after_faculty == "Joshi"
    assert ch.after_start_time == "12:00"
    db.close()


def test_5_sequential_disruptions_preserve_previous_changes():
    db = make_db()
    # First disruption: Patil leave after 11
    entries, fac, rooms, avail, blocked = load_engine_state(db)
    d1 = ResolvedDisruption(
        raw_message="Patil sir is on leave after 11.",
        resource_type="teacher",
        resource_name="Patil",
        start_time="11:00",
        end_time="13:00",
        scope="period",
        interpreted_summary="Patil unavailable 11:00–13:00",
    )
    _, alts1, _, _ = generate_alternatives(entries, fac, rooms, avail, blocked, d1)
    assert alts1
    apply_timetable_changes(db, d1, alts1[0], [])
    chosen_fac_1 = alts1[0].changes[0].after_faculty

    # Second disruption: Lab 2 down today
    entries2, fac2, rooms2, avail2, blocked2 = load_engine_state(db)
    d2 = ResolvedDisruption(
        raw_message="Lab 2 PCs are down today.",
        resource_type="lab",
        resource_name="Lab 2",
        start_time="10:00",
        end_time="13:00",
        scope="today",
        interpreted_summary="Lab 2 unavailable 10:00–13:00",
    )
    affected2, alts2, _, no_sol2 = generate_alternatives(
        entries2, fac2, rooms2, avail2, blocked2, d2
    )
    assert not no_sol2
    assert len(affected2) == 1
    assert affected2[0]["subject"] == "DBMS Lab"
    apply_timetable_changes(db, d2, alts2[0], [])

    # Verify BOTH changes are preserved in DB
    syb_dsa = db.query(TimetableEntry).filter_by(entry_code="TT-003").first()
    sya_dbms = db.query(TimetableEntry).filter_by(entry_code="TT-002").first()
    sya_dsa = db.query(TimetableEntry).filter_by(entry_code="TT-001").first()

    assert sya_dsa.faculty_name == "Patil"
    assert sya_dsa.start_time == "10:00"
    assert syb_dsa.faculty_name == chosen_fac_1
    assert syb_dsa.room_name == "302"
    assert sya_dbms.room_name == "Lab 1"
    assert sya_dbms.start_time == "12:00"
    assert sya_dbms.faculty_name == "Kulkarni"

    # Undo last change (should revert ONLY Lab 2 change and preserve Patil fix!)
    restored = rollback_timetable_changes(db)
    assert restored.version_number == 2
    syb_dsa_after = db.query(TimetableEntry).filter_by(entry_code="TT-003").first()
    sya_dbms_after = db.query(TimetableEntry).filter_by(entry_code="TT-002").first()
    assert syb_dsa_after.faculty_name == chosen_fac_1
    assert sya_dbms_after.room_name == "Lab 2"
    assert sya_dbms_after.start_time == "11:00"
    db.close()


def test_7_no_valid_solution():
    db = make_db()
    # Apply Lab 2 down first, then block Lab 1 too
    entries, fac, rooms, avail, blocked = load_engine_state(db)
    d1 = ResolvedDisruption(
        raw_message="Lab 2 PCs are down today.",
        resource_type="lab",
        resource_name="Lab 2",
        start_time="10:00",
        end_time="13:00",
        scope="today",
        interpreted_summary="Lab 2 unavailable today",
    )
    _, alts1, _, _ = generate_alternatives(entries, fac, rooms, avail, blocked, d1)
    apply_timetable_changes(db, d1, alts1[0], [])

    entries2, fac2, rooms2, avail2, blocked2 = load_engine_state(db)
    d2 = ResolvedDisruption(
        raw_message="Lab 1 is unavailable today.",
        resource_type="lab",
        resource_name="Lab 1",
        start_time="10:00",
        end_time="13:00",
        scope="today",
        interpreted_summary="Lab 1 unavailable today",
    )
    affected2, alts2, rejected2, no_sol2 = generate_alternatives(
        entries2, fac2, rooms2, avail2, blocked2, d2
    )
    assert len(affected2) == 1
    assert len(alts2) == 0
    assert len(no_sol2) == 1
    assert no_sol2[0].class_name == "SY-A"
    assert "DBMS Lab" in no_sol2[0].subject
    assert len(rejected2) > 0
    db.close()


def test_8_conflict_validators_reject_overlaps():
    db = make_db()
    entries, _, _, _, _ = load_engine_state(db)
    # Assigning Kulkarni to SY-B DSA 11-12 clashes with SY-A DBMS Lab 11-12
    ok_t, msg_t = validate_teacher_conflicts(entries, "TT-003", "Kulkarni", "11:00", "12:00")
    assert not ok_t
    assert "Kulkarni" in msg_t

    # Moving SY-B Maths into 11-12 clashes with SY-B DSA 11-12
    ok_c, msg_c = validate_class_conflicts(entries, "TT-004", "SY-B", "11:00", "12:00")
    assert not ok_c
    assert "SY-B" in msg_c

    # Moving SY-A DSA into Room 302 at 11-12 clashes with SY-B DSA in 302
    ok_r, msg_r = validate_room_conflicts(entries, "TT-001", "302", "11:00", "12:00")
    assert not ok_r
    assert "302" in msg_r

    # Partial overlap check: 10:30-11:30 overlaps 10:00-11:00 and 11:00-12:00
    ok_p, _ = validate_teacher_conflicts(entries, "TT-999", "Patil", "10:30", "11:30")
    assert not ok_p
    db.close()


def test_patil_full_day_multi_entry_simultaneous():
    db = make_db()
    entries, fac, rooms, avail, blocked = load_engine_state(db)
    dis = ResolvedDisruption(
        raw_message="Patil sir cannot take classes today.",
        resource_type="teacher",
        resource_name="Patil",
        start_time="10:00",
        end_time="13:00",
        scope="today",
        interpreted_summary="Patil unavailable today",
    )
    affected, alts, _, no_sol = generate_alternatives(
        entries, fac, rooms, avail, blocked, dis
    )
    assert not no_sol
    assert len(affected) == 2
    assert len(alts) >= 1
    best = alts[0]
    assert best.validation_passed is True
    assert len(best.changes) == 2
    by_code = {c.entry_code: c for c in best.changes}
    assert by_code["TT-001"].after_faculty == "Joshi"
    assert by_code["TT-003"].after_faculty == "Deshmukh"
    db.close()


def test_repair_previously_modified_entry():
    """If Deshmukh is assigned to SY-B DSA 11-12, and then Deshmukh is unavailable, repair it with Joshi!"""
    db = make_db()
    entries, fac, rooms, avail, blocked = load_engine_state(db)
    d1 = ResolvedDisruption(
        raw_message="Patil sir is on leave after 11.",
        resource_type="teacher",
        resource_name="Patil",
        start_time="11:00",
        end_time="13:00",
        scope="period",
        interpreted_summary="Patil unavailable 11:00–13:00",
    )
    _, alts1, _, _ = generate_alternatives(entries, fac, rooms, avail, blocked, d1)
    assert alts1[0].changes[0].after_faculty == "Deshmukh"
    apply_timetable_changes(db, d1, alts1[0], [])

    entries2, fac2, rooms2, avail2, blocked2 = load_engine_state(db)
    d2 = ResolvedDisruption(
        raw_message="Deshmukh sir is unavailable after 11.",
        resource_type="teacher",
        resource_name="Deshmukh",
        start_time="11:00",
        end_time="13:00",
        scope="period",
        interpreted_summary="Deshmukh unavailable 11:00–13:00",
    )
    affected2, alts2, _, no_sol2 = generate_alternatives(entries2, fac2, rooms2, avail2, blocked2, d2)
    assert not no_sol2
    assert len(affected2) == 1
    assert affected2[0]["entry_code"] == "TT-003"
    assert alts2[0].changes[0].was_previously_modified is True
    # Must NOT revert to blocked Patil; must pick Joshi!
    assert alts2[0].changes[0].after_faculty == "Joshi"
    db.close()
