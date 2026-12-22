from __future__ import annotations

import json
from typing import Literal, Optional

from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel, Field, field_validator
from sqlalchemy.orm import Session

from .database import get_db
from .models import Disruption, Faculty, ResourceAvailability, Room, TimetableEntry
from .time_utils import (
    format_slot_compact,
    format_slot_label,
    interval_contains,
    intervals_overlap,
    minutes_to_hhmm,
    normalize_time_str,
    parse_time_to_minutes,
    subtract_intervals,
)

router = APIRouter(prefix="/api/admin", tags=["administration"])


# ---------------------------------------------------------------------------
# Pydantic Schemas
# ---------------------------------------------------------------------------

class FacultyCreate(BaseModel):
    name: str = Field(..., min_length=1, max_length=100)
    department: str = Field(default="Computer Engineering", min_length=1, max_length=120)
    email: Optional[str] = Field(default=None, max_length=120)
    eligible_subjects: list[str] = Field(default_factory=list)
    availability_status: Literal["active", "on_leave", "unavailable"] = "active"
    status_note: Optional[str] = Field(default=None, max_length=240)

    @field_validator("name", "department")
    @classmethod
    def strip_required(cls, v: str) -> str:
        cleaned = v.strip()
        if not cleaned:
            raise ValueError("Field cannot be blank.")
        return cleaned


class FacultyUpdate(BaseModel):
    name: Optional[str] = Field(default=None, min_length=1, max_length=100)
    department: Optional[str] = Field(default=None, min_length=1, max_length=120)
    email: Optional[str] = Field(default=None, max_length=120)
    eligible_subjects: Optional[list[str]] = None
    availability_status: Optional[Literal["active", "on_leave", "unavailable"]] = None
    status_note: Optional[str] = Field(default=None, max_length=240)


class RoomCreate(BaseModel):
    name: str = Field(..., min_length=1, max_length=100)
    room_type: Literal["classroom", "lab"]
    capacity: Optional[int] = Field(default=None, gt=0, le=1000)
    room_subtype: Optional[str] = Field(default=None, max_length=60)
    equipment_status: Literal["operational", "partial_outage", "outage"] = "operational"
    equipment_notes: Optional[str] = Field(default=None, max_length=300)
    availability_status: Literal["active", "unavailable", "maintenance"] = "active"
    status_note: Optional[str] = Field(default=None, max_length=240)

    @field_validator("name")
    @classmethod
    def strip_name(cls, v: str) -> str:
        cleaned = v.strip()
        if not cleaned:
            raise ValueError("Room/lab name cannot be blank.")
        return cleaned


class RoomUpdate(BaseModel):
    name: Optional[str] = Field(default=None, min_length=1, max_length=100)
    room_type: Optional[Literal["classroom", "lab"]] = None
    capacity: Optional[int] = Field(default=None, gt=0, le=1000)
    room_subtype: Optional[str] = Field(default=None, max_length=60)
    equipment_status: Optional[Literal["operational", "partial_outage", "outage"]] = None
    equipment_notes: Optional[str] = Field(default=None, max_length=300)
    availability_status: Optional[Literal["active", "unavailable", "maintenance"]] = None
    status_note: Optional[str] = Field(default=None, max_length=240)


class SlotUpdateRequest(BaseModel):
    resource_type: Literal["faculty", "room", "lab"]
    resource_name: str = Field(..., min_length=1, max_length=100)
    start_time: str
    end_time: str
    state: Literal["free", "unavailable", "unspecified"]
    note: Optional[str] = Field(default=None, max_length=200)

    @field_validator("start_time", "end_time")
    @classmethod
    def norm(cls, v: str) -> str:
        return normalize_time_str(v)


def _canon_room_key(name: str) -> str:
    c = name.strip().lower()
    if c.startswith("room "):
        c = c[5:].strip()
    return c


def _parse_subjects(raw: Optional[str]) -> list[str]:
    try:
        val = json.loads(raw or "[]")
        return [str(x).strip() for x in val if str(x).strip()] if isinstance(val, list) else []
    except Exception:
        return []


def _serialize_faculty(f: Faculty, db: Session) -> dict:
    entries = (
        db.query(TimetableEntry)
        .filter(TimetableEntry.faculty_name.ilike(f.name))
        .all()
    )
    entries.sort(key=lambda e: parse_time_to_minutes(e.start_time))
    avail_rows = (
        db.query(ResourceAvailability)
        .filter(
            ResourceAvailability.resource_type == "faculty",
            ResourceAvailability.resource_name.ilike(f.name),
        )
        .all()
    )
    free_wins = [
        {
            "id": a.id,
            "start_time": a.start_time,
            "end_time": a.end_time,
            "slot_label": format_slot_label(a.start_time, a.end_time),
            "note": a.note,
        }
        for a in avail_rows
        if (getattr(a, "entry_type", "free") or "free") == "free"
    ]
    unavail_wins = [
        {
            "id": a.id,
            "start_time": a.start_time,
            "end_time": a.end_time,
            "slot_label": format_slot_label(a.start_time, a.end_time),
            "note": a.note,
        }
        for a in avail_rows
        if (getattr(a, "entry_type", "free") or "free") == "unavailable"
    ]
    return {
        "id": f.id,
        "name": f.name,
        "department": f.department,
        "email": f.email,
        "eligible_subjects": _parse_subjects(f.eligible_subjects_json),
        "availability_status": f.availability_status or "active",
        "status_note": f.status_note,
        "free_windows": free_wins,
        "unavailable_windows": unavail_wins,
        "assigned_lectures": [
            {
                "entry_code": e.entry_code,
                "class_name": e.class_name,
                "subject": e.subject,
                "room_name": e.room_name,
                "slot_label": format_slot_label(e.start_time, e.end_time),
                "slot_compact": format_slot_compact(e.start_time, e.end_time),
                "status": e.status,
            }
            for e in entries
        ],
    }


def _serialize_room(r: Room, db: Session) -> dict:
    r_key = _canon_room_key(r.name)
    all_entries = db.query(TimetableEntry).all()
    entries = [e for e in all_entries if _canon_room_key(e.room_name) == r_key]
    entries.sort(key=lambda e: parse_time_to_minutes(e.start_time))

    all_avail = (
        db.query(ResourceAvailability)
        .filter(ResourceAvailability.resource_type.in_(["room", "lab"]))
        .all()
    )
    matching_avail = [a for a in all_avail if _canon_room_key(a.resource_name) == r_key]
    free_wins = [
        {
            "id": a.id,
            "start_time": a.start_time,
            "end_time": a.end_time,
            "slot_label": format_slot_label(a.start_time, a.end_time),
            "note": a.note,
        }
        for a in matching_avail
        if (getattr(a, "entry_type", "free") or "free") == "free"
    ]
    unavail_wins = [
        {
            "id": a.id,
            "start_time": a.start_time,
            "end_time": a.end_time,
            "slot_label": format_slot_label(a.start_time, a.end_time),
            "note": a.note,
        }
        for a in matching_avail
        if (getattr(a, "entry_type", "free") or "free") == "unavailable"
    ]
    return {
        "id": r.id,
        "name": r.name,
        "room_type": r.room_type,
        "capacity": r.capacity,
        "room_subtype": r.room_subtype,
        "equipment_status": r.equipment_status or "operational",
        "equipment_notes": r.equipment_notes,
        "availability_status": r.availability_status or "active",
        "status_note": r.status_note,
        "free_windows": free_wins,
        "unavailable_windows": unavail_wins,
        "assigned_lectures": [
            {
                "entry_code": e.entry_code,
                "class_name": e.class_name,
                "subject": e.subject,
                "faculty_name": e.faculty_name,
                "is_lab": e.is_lab,
                "slot_label": format_slot_label(e.start_time, e.end_time),
                "slot_compact": format_slot_compact(e.start_time, e.end_time),
                "status": e.status,
            }
            for e in entries
        ],
    }


# ---------------------------------------------------------------------------
# Faculty Management Endpoints
# ---------------------------------------------------------------------------

@router.get("/faculty")
def list_faculty(db: Session = Depends(get_db)):
    rows = db.query(Faculty).order_by(Faculty.name).all()
    return [_serialize_faculty(f, db) for f in rows]


@router.post("/faculty", status_code=201)
def create_faculty(req: FacultyCreate, db: Session = Depends(get_db)):
    dup = db.query(Faculty).filter(Faculty.name.ilike(req.name)).first()
    if dup:
        raise HTTPException(
            status_code=409,
            detail=f"Faculty '{req.name}' already exists in the registry.",
        )
    subjects = [s.strip() for s in req.eligible_subjects if s.strip()]
    row = Faculty(
        name=req.name,
        department=req.department,
        email=(req.email.strip() if req.email else None),
        eligible_subjects_json=json.dumps(subjects),
        availability_status=req.availability_status,
        status_note=(req.status_note.strip() if req.status_note else None),
    )
    db.add(row)
    db.commit()
    db.refresh(row)
    return _serialize_faculty(row, db)


@router.patch("/faculty/{faculty_id}")
def update_faculty(faculty_id: int, req: FacultyUpdate, db: Session = Depends(get_db)):
    row = db.query(Faculty).filter(Faculty.id == faculty_id).first()
    if not row:
        raise HTTPException(status_code=404, detail="Faculty member not found.")

    old_name = row.name
    if req.name is not None:
        new_name = req.name.strip()
        if not new_name:
            raise HTTPException(status_code=400, detail="Faculty name cannot be blank.")
        if new_name.lower() != old_name.lower():
            dup = db.query(Faculty).filter(Faculty.name.ilike(new_name)).first()
            if dup:
                raise HTTPException(status_code=409, detail=f"Faculty '{new_name}' already exists.")
            row.name = new_name
            # Cascade rename cleanly to maintain referential integrity
            db.query(TimetableEntry).filter(TimetableEntry.faculty_name.ilike(old_name)).update(
                {"faculty_name": new_name}, synchronize_session=False
            )
            db.query(ResourceAvailability).filter(
                ResourceAvailability.resource_type == "faculty",
                ResourceAvailability.resource_name.ilike(old_name),
            ).update({"resource_name": new_name}, synchronize_session=False)

    if req.department is not None:
        row.department = req.department.strip() or row.department
    if req.email is not None:
        row.email = req.email.strip() or None
    if req.eligible_subjects is not None:
        row.eligible_subjects_json = json.dumps(
            [s.strip() for s in req.eligible_subjects if s.strip()]
        )
    if req.availability_status is not None:
        row.availability_status = req.availability_status
    if req.status_note is not None:
        row.status_note = req.status_note.strip() or None

    db.commit()
    db.refresh(row)
    return _serialize_faculty(row, db)


@router.delete("/faculty/{faculty_id}")
def delete_faculty(faculty_id: int, db: Session = Depends(get_db)):
    row = db.query(Faculty).filter(Faculty.id == faculty_id).first()
    if not row:
        raise HTTPException(status_code=404, detail="Faculty member not found.")
    assigned = db.query(TimetableEntry).filter(TimetableEntry.faculty_name.ilike(row.name)).all()
    if assigned:
        names = ", ".join(f"{e.class_name} {e.subject}" for e in assigned)
        raise HTTPException(
            status_code=409,
            detail=f"Cannot delete {row.name}: currently assigned to {names}. Reassign those lectures first.",
        )
    db.query(ResourceAvailability).filter(
        ResourceAvailability.resource_type == "faculty",
        ResourceAvailability.resource_name.ilike(row.name),
    ).delete(synchronize_session=False)
    db.delete(row)
    db.commit()
    return {"deleted": True, "id": faculty_id}


# ---------------------------------------------------------------------------
# Classroom & Laboratory Management Endpoints
# ---------------------------------------------------------------------------

@router.get("/rooms")
def list_rooms(
    room_type: Optional[Literal["classroom", "lab"]] = Query(default=None),
    db: Session = Depends(get_db),
):
    q = db.query(Room)
    if room_type:
        q = q.filter(Room.room_type == room_type)
    rows = q.order_by(Room.name).all()
    return [_serialize_room(r, db) for r in rows]


@router.post("/rooms", status_code=201)
def create_room(req: RoomCreate, db: Session = Depends(get_db)):
    clean_name = req.name.strip()
    if req.room_type == "classroom" and clean_name.lower().startswith("room "):
        clean_name = clean_name[5:].strip()
    canon_key = _canon_room_key(clean_name)
    for existing in db.query(Room).all():
        if _canon_room_key(existing.name) == canon_key:
            raise HTTPException(
                status_code=409,
                detail=f"Room/laboratory '{existing.name}' already exists.",
            )

    row = Room(
        name=clean_name,
        room_type=req.room_type,
        capacity=req.capacity,
        room_subtype=(req.room_subtype.strip() if req.room_subtype else None),
        equipment_status=req.equipment_status,
        equipment_notes=(req.equipment_notes.strip() if req.equipment_notes else None),
        availability_status=req.availability_status,
        status_note=(req.status_note.strip() if req.status_note else None),
    )
    db.add(row)
    db.commit()
    db.refresh(row)
    return _serialize_room(row, db)


@router.patch("/rooms/{room_id}")
def update_room(room_id: int, req: RoomUpdate, db: Session = Depends(get_db)):
    row = db.query(Room).filter(Room.id == room_id).first()
    if not row:
        raise HTTPException(status_code=404, detail="Room/laboratory not found.")

    old_name = row.name
    old_key = _canon_room_key(old_name)
    if req.name is not None:
        new_name = req.name.strip()
        if (req.room_type or row.room_type) == "classroom" and new_name.lower().startswith("room "):
            new_name = new_name[5:].strip()
        if not new_name:
            raise HTTPException(status_code=400, detail="Room/lab name cannot be blank.")
        new_key = _canon_room_key(new_name)
        if new_key != old_key:
            for existing in db.query(Room).all():
                if existing.id != row.id and _canon_room_key(existing.name) == new_key:
                    raise HTTPException(
                        status_code=409, detail=f"Room/laboratory '{existing.name}' already exists."
                    )
            row.name = new_name
            for e in db.query(TimetableEntry).all():
                if _canon_room_key(e.room_name) == old_key:
                    e.room_name = new_name
            for a in db.query(ResourceAvailability).filter(ResourceAvailability.resource_type.in_(["room", "lab"])).all():
                if _canon_room_key(a.resource_name) == old_key:
                    a.resource_name = new_name

    # Prevent turning a lab currently hosting practical sessions into a regular classroom
    if req.room_type is not None and req.room_type != row.room_type:
        if req.room_type == "classroom":
            lab_entries = [
                e for e in db.query(TimetableEntry).all()
                if e.is_lab and _canon_room_key(e.room_name) == _canon_room_key(row.name)
            ]
            if lab_entries:
                names = ", ".join(f"{e.class_name} {e.subject}" for e in lab_entries)
                raise HTTPException(
                    status_code=409,
                    detail=f"Cannot convert {row.name} to a classroom while hosting practical session(s): {names}.",
                )
        row.room_type = req.room_type
        for a in db.query(ResourceAvailability).filter(ResourceAvailability.resource_type.in_(["room", "lab"])).all():
            if _canon_room_key(a.resource_name) == _canon_room_key(row.name):
                a.resource_type = req.room_type

    if req.capacity is not None:
        row.capacity = req.capacity
    if req.room_subtype is not None:
        row.room_subtype = req.room_subtype.strip() or None
    if req.equipment_status is not None:
        row.equipment_status = req.equipment_status
    if req.equipment_notes is not None:
        row.equipment_notes = req.equipment_notes.strip() or None
    if req.availability_status is not None:
        row.availability_status = req.availability_status
    if req.status_note is not None:
        row.status_note = req.status_note.strip() or None

    db.commit()
    db.refresh(row)
    return _serialize_room(row, db)


@router.delete("/rooms/{room_id}")
def delete_room(room_id: int, db: Session = Depends(get_db)):
    row = db.query(Room).filter(Room.id == room_id).first()
    if not row:
        raise HTTPException(status_code=404, detail="Room/laboratory not found.")
    r_key = _canon_room_key(row.name)
    assigned = [e for e in db.query(TimetableEntry).all() if _canon_room_key(e.room_name) == r_key]
    if assigned:
        names = ", ".join(f"{e.class_name} {e.subject}" for e in assigned)
        raise HTTPException(
            status_code=409,
            detail=f"Cannot delete {row.name}: currently assigned to {names}. Reassign those sessions first.",
        )
    for a in db.query(ResourceAvailability).filter(ResourceAvailability.resource_type.in_(["room", "lab"])).all():
        if _canon_room_key(a.resource_name) == r_key:
            db.delete(a)
    db.delete(row)
    db.commit()
    return {"deleted": True, "id": room_id}


# ---------------------------------------------------------------------------
# Timetable-Based Availability Matrix
# ---------------------------------------------------------------------------

def _get_matrix_slots(db: Session) -> list[tuple[str, str]]:
    points: set[int] = {10 * 60, 11 * 60, 12 * 60, 13 * 60}
    for e in db.query(TimetableEntry).all():
        points.add(parse_time_to_minutes(e.start_time))
        points.add(parse_time_to_minutes(e.end_time))
    for a in db.query(ResourceAvailability).all():
        points.add(parse_time_to_minutes(a.start_time))
        points.add(parse_time_to_minutes(a.end_time))

    min_t, max_t = min(points), max(points)
    slots: list[tuple[str, str]] = []
    cur = min_t
    while cur + 60 <= max_t:
        slots.append((minutes_to_hhmm(cur), minutes_to_hhmm(cur + 60)))
        cur += 60
    return slots


@router.get("/availability/matrix")
def get_availability_matrix(db: Session = Depends(get_db)):
    slots = _get_matrix_slots(db)
    entries = db.query(TimetableEntry).all()
    avail_rows = db.query(ResourceAvailability).all()
    active_disruptions = db.query(Disruption).filter(Disruption.status == "applied").all()

    slot_objs = [
        {
            "start_time": s,
            "end_time": e,
            "label": format_slot_label(s, e),
            "compact": format_slot_compact(s, e),
        }
        for s, e in slots
    ]

    def cell_state(r_type: str, r_name: str, r_status: str, eq_status: str, s: str, e: str) -> dict:
        key_fn = (lambda x: _canon_room_key(x)) if r_type in ("room", "lab") else (lambda x: x.strip().lower())
        r_key = key_fn(r_name)

        # Check active assigned lecture overlap
        for ent in entries:
            ent_key = key_fn(ent.room_name) if r_type in ("room", "lab") else key_fn(ent.faculty_name)
            if ent_key == r_key and intervals_overlap(ent.start_time, ent.end_time, s, e):
                return {
                    "state": "assigned",
                    "detail": f"{ent.class_name} {ent.subject}",
                    "entry_code": ent.entry_code,
                    "locked": False,
                }

        # Check active disruption block
        for dis in active_disruptions:
            same_kind = (
                (r_type == "faculty" and dis.resource_type in ("teacher", "faculty"))
                or (r_type in ("room", "lab") and dis.resource_type in ("room", "lab"))
            )
            if same_kind and key_fn(dis.resource_name) == r_key and intervals_overlap(dis.start_time, dis.end_time, s, e):
                return {
                    "state": "blocked",
                    "detail": f"{dis.code}: Active disruption",
                    "locked": True,
                }

        # Check resource-level leave / outage
        if r_status != "active" or eq_status == "outage":
            return {
                "state": "unavailable",
                "detail": "Equipment outage" if eq_status == "outage" else r_status.replace("_", " ").title(),
                "locked": True,
            }

        # Check explicit slot-level unavailable windows
        for a in avail_rows:
            same_kind = (
                (r_type == "faculty" and a.resource_type == "faculty")
                or (r_type in ("room", "lab") and a.resource_type in ("room", "lab"))
            )
            if same_kind and key_fn(a.resource_name) == r_key and (getattr(a, "entry_type", "free") or "free") == "unavailable":
                if intervals_overlap(a.start_time, a.end_time, s, e):
                    return {"state": "unavailable", "detail": a.note or "Marked unavailable", "locked": False}

        # Check explicit declared free windows
        for a in avail_rows:
            same_kind = (
                (r_type == "faculty" and a.resource_type == "faculty")
                or (r_type in ("room", "lab") and a.resource_type in ("room", "lab"))
            )
            if same_kind and key_fn(a.resource_name) == r_key and (getattr(a, "entry_type", "free") or "free") == "free":
                if interval_contains(a.start_time, a.end_time, s, e):
                    return {"state": "free", "detail": a.note or "Explicitly free", "locked": False}

        return {"state": "unspecified", "detail": "Not listed", "locked": False}

    resources_out: list[dict] = []
    for f in db.query(Faculty).order_by(Faculty.name).all():
        resources_out.append(
            {
                "id": f"faculty-{f.id}",
                "db_id": f.id,
                "resource_type": "faculty",
                "name": f.name,
                "meta": f.department,
                "status": f.availability_status or "active",
                "cells": {
                    f"{s}-{e}": cell_state("faculty", f.name, f.availability_status or "active", "operational", s, e)
                    for s, e in slots
                },
            }
        )

    for r in db.query(Room).order_by(Room.room_type, Room.name).all():
        resources_out.append(
            {
                "id": f"{r.room_type}-{r.id}",
                "db_id": r.id,
                "resource_type": r.room_type,
                "name": r.name,
                "meta": r.room_subtype or ("Laboratory" if r.room_type == "lab" else "Classroom"),
                "status": r.availability_status or "active",
                "equipment_status": r.equipment_status or "operational",
                "cells": {
                    f"{s}-{e}": cell_state(
                        r.room_type,
                        r.name,
                        r.availability_status or "active",
                        r.equipment_status or "operational",
                        s,
                        e,
                    )
                    for s, e in slots
                },
            }
        )

    return {"slots": slot_objs, "resources": resources_out}


@router.put("/availability/slot")
def set_availability_slot(req: SlotUpdateRequest, db: Session = Depends(get_db)):
    s_min = parse_time_to_minutes(req.start_time)
    e_min = parse_time_to_minutes(req.end_time)
    if e_min <= s_min:
        raise HTTPException(status_code=400, detail="End time must be after start time.")

    # Verify resource exists
    if req.resource_type == "faculty":
        fac = db.query(Faculty).filter(Faculty.name.ilike(req.resource_name.strip())).first()
        if not fac:
            raise HTTPException(status_code=404, detail=f"Faculty '{req.resource_name}' not found.")
        canon_name = fac.name
        canon_type = "faculty"
        key_fn = lambda x: x.strip().lower()
    else:
        r_key = _canon_room_key(req.resource_name)
        room = next(
            (r for r in db.query(Room).all() if _canon_room_key(r.name) == r_key),
            None,
        )
        if not room:
            raise HTTPException(status_code=404, detail=f"Room/lab '{req.resource_name}' not found.")
        canon_name = room.name
        canon_type = room.room_type
        key_fn = _canon_room_key

    # Prevent marking an already-assigned slot as "free" (overlap prevention!)
    if req.state == "free":
        for ent in db.query(TimetableEntry).all():
            ent_key = key_fn(ent.room_name) if canon_type in ("room", "lab") else key_fn(ent.faculty_name)
            if ent_key == key_fn(canon_name) and intervals_overlap(
                ent.start_time, ent.end_time, req.start_time, req.end_time
            ):
                raise HTTPException(
                    status_code=409,
                    detail=f"Cannot mark {canon_name} as free during {format_slot_label(req.start_time, req.end_time)}: already assigned to {ent.class_name} {ent.subject}.",
                )

    # Subtract [s_min, e_min) from any existing windows overlapping this slot (preserving adjacent hours!)
    existing = db.query(ResourceAvailability).all()
    for a in existing:
        same_kind = (
            (canon_type == "faculty" and a.resource_type == "faculty")
            or (canon_type in ("room", "lab") and a.resource_type in ("room", "lab"))
        )
        if not same_kind or key_fn(a.resource_name) != key_fn(canon_name):
            continue
        if not intervals_overlap(a.start_time, a.end_time, req.start_time, req.end_time):
            continue
        a_s = parse_time_to_minutes(a.start_time)
        a_e = parse_time_to_minutes(a.end_time)
        rem = subtract_intervals([(a_s, a_e)], [(s_min, e_min)])
        old_type = getattr(a, "entry_type", "free") or "free"
        old_note = a.note
        db.delete(a)
        for rs, re in rem:
            db.add(
                ResourceAvailability(
                    resource_type=canon_type,
                    resource_name=canon_name,
                    start_time=minutes_to_hhmm(rs),
                    end_time=minutes_to_hhmm(re),
                    entry_type=old_type,
                    note=old_note,
                )
            )

    if req.state in ("free", "unavailable"):
        db.add(
            ResourceAvailability(
                resource_type=canon_type,
                resource_name=canon_name,
                start_time=req.start_time,
                end_time=req.end_time,
                entry_type=req.state,
                note=req.note or (
                    "Declared free via Availability Matrix"
                    if req.state == "free"
                    else "Marked unavailable via Availability Matrix"
                ),
            )
        )

    db.commit()
    return {
        "success": True,
        "resource_name": canon_name,
        "slot": format_slot_label(req.start_time, req.end_time),
        "state": req.state,
    }
