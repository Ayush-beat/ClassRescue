import json
from sqlalchemy.orm import Session

from .models import (
    Disruption,
    Faculty,
    ResourceAvailability,
    Room,
    ScheduleChange,
    ScheduleVersion,
    StudentNotification,
    TimetableEntry,
)

# Exact sample data supplied by AIgnite 2026 organisers
INITIAL_FACULTY = [
    {"name": "Patil", "department": "Computer Engineering"},
    {"name": "Kulkarni", "department": "Computer Engineering"},
    {"name": "Joshi", "department": "Computer Engineering"},
    {"name": "Deshmukh", "department": "Computer Engineering"},
]

INITIAL_ROOMS = [
    {"name": "301", "room_type": "classroom"},
    {"name": "302", "room_type": "classroom"},
    {"name": "303", "room_type": "classroom"},
    {"name": "Lab 1", "room_type": "lab"},
    {"name": "Lab 2", "room_type": "lab"},
]

INITIAL_TIMETABLE = [
    {
        "entry_code": "TT-001",
        "class_name": "SY-A",
        "subject": "DSA",
        "faculty_name": "Patil",
        "room_name": "301",
        "room_type": "classroom",
        "is_lab": False,
        "start_time": "10:00",
        "end_time": "11:00",
    },
    {
        "entry_code": "TT-002",
        "class_name": "SY-A",
        "subject": "DBMS Lab",
        "faculty_name": "Kulkarni",
        "room_name": "Lab 2",
        "room_type": "lab",
        "is_lab": True,
        "start_time": "11:00",
        "end_time": "12:00",
    },
    {
        "entry_code": "TT-003",
        "class_name": "SY-B",
        "subject": "DSA",
        "faculty_name": "Patil",
        "room_name": "302",
        "room_type": "classroom",
        "is_lab": False,
        "start_time": "11:00",
        "end_time": "12:00",
    },
    {
        "entry_code": "TT-004",
        "class_name": "SY-B",
        "subject": "Maths",
        "faculty_name": "Joshi",
        "room_name": "302",
        "room_type": "classroom",
        "is_lab": False,
        "start_time": "12:00",
        "end_time": "13:00",
    },
]

# Explicitly supplied free periods only. Do NOT assume other free periods.
INITIAL_AVAILABILITY = [
    {
        "resource_type": "faculty",
        "resource_name": "Joshi",
        "start_time": "10:00",
        "end_time": "12:00",
        "note": "Explicitly listed free period",
    },
    {
        "resource_type": "faculty",
        "resource_name": "Deshmukh",
        "start_time": "11:00",
        "end_time": "13:00",
        "note": "Explicitly listed free period",
    },
    {
        "resource_type": "faculty",
        "resource_name": "Kulkarni",
        "start_time": "12:00",
        "end_time": "13:00",
        "note": "Explicitly listed free period",
    },
    {
        "resource_type": "room",
        "resource_name": "303",
        "start_time": "10:00",
        "end_time": "13:00",
        "note": "Explicitly listed free period",
    },
    {
        "resource_type": "lab",
        "resource_name": "Lab 1",
        "start_time": "12:00",
        "end_time": "13:00",
        "note": "Explicitly listed free period",
    },
]


def serialize_entry(entry: TimetableEntry) -> dict:
    return {
        "entry_code": entry.entry_code,
        "class_name": entry.class_name,
        "subject": entry.subject,
        "faculty_name": entry.faculty_name,
        "room_name": entry.room_name,
        "room_type": entry.room_type,
        "is_lab": entry.is_lab,
        "start_time": entry.start_time,
        "end_time": entry.end_time,
        "original_faculty_name": entry.original_faculty_name,
        "original_room_name": entry.original_room_name,
        "original_start_time": entry.original_start_time,
        "original_end_time": entry.original_end_time,
        "status": entry.status,
        "modification_reason": entry.modification_reason,
        "last_disruption_id": entry.last_disruption_id,
    }


def seed_database(db: Session, force_reset: bool = False) -> None:
    if force_reset:
        db.query(StudentNotification).delete()
        db.query(ScheduleChange).delete()
        db.query(ScheduleVersion).delete()
        db.query(TimetableEntry).delete()
        db.query(Disruption).delete()
        db.query(ResourceAvailability).delete()
        db.query(Room).delete()
        db.query(Faculty).delete()
        db.commit()

    if db.query(TimetableEntry).count() > 0:
        return

    for fac in INITIAL_FACULTY:
        db.add(Faculty(**fac))

    for room in INITIAL_ROOMS:
        db.add(Room(**room))

    for avail in INITIAL_AVAILABILITY:
        db.add(ResourceAvailability(**avail))

    entries: list[TimetableEntry] = []
    for item in INITIAL_TIMETABLE:
        entry = TimetableEntry(
            entry_code=item["entry_code"],
            class_name=item["class_name"],
            subject=item["subject"],
            faculty_name=item["faculty_name"],
            room_name=item["room_name"],
            room_type=item["room_type"],
            is_lab=item["is_lab"],
            start_time=item["start_time"],
            end_time=item["end_time"],
            original_faculty_name=item["faculty_name"],
            original_room_name=item["room_name"],
            original_start_time=item["start_time"],
            original_end_time=item["end_time"],
            status="original",
            modification_reason=None,
            last_disruption_id=None,
        )
        db.add(entry)
        entries.append(entry)

    db.flush()

    v1 = ScheduleVersion(
        version_number=1,
        label="Initial Baseline Schedule",
        description="Original academic timetable loaded from department schedule.",
        disruption_id=None,
        snapshot_json=json.dumps([serialize_entry(e) for e in entries]),
        active_disruption_ids_json=json.dumps([]),
        is_current=True,
    )
    db.add(v1)
    db.commit()
