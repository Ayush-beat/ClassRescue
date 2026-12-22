from datetime import datetime, timezone
from sqlalchemy import (
    Boolean,
    Column,
    DateTime,
    ForeignKey,
    Integer,
    String,
    Text,
)
from sqlalchemy.orm import relationship

from .database import Base


def utc_now() -> datetime:
    return datetime.now(timezone.utc)


class Faculty(Base):
    __tablename__ = "faculty"

    id = Column(Integer, primary_key=True, index=True)
    name = Column(String(100), unique=True, nullable=False, index=True)
    department = Column(String(120), nullable=False, default="Computer Engineering")
    email = Column(String(120), nullable=True)
    eligible_subjects_json = Column(Text, nullable=False, default="[]")
    availability_status = Column(String(25), nullable=False, default="active")  # "active" | "on_leave" | "unavailable"
    status_note = Column(String(240), nullable=True)


class Room(Base):
    __tablename__ = "rooms"

    id = Column(Integer, primary_key=True, index=True)
    name = Column(String(100), unique=True, nullable=False, index=True)
    room_type = Column(String(30), nullable=False)  # "classroom" | "lab"
    capacity = Column(Integer, nullable=True)
    room_subtype = Column(String(60), nullable=True)
    equipment_status = Column(String(30), nullable=False, default="operational")  # "operational" | "partial_outage" | "outage"
    equipment_notes = Column(String(300), nullable=True)
    availability_status = Column(String(25), nullable=False, default="active")  # "active" | "unavailable" | "maintenance"
    status_note = Column(String(240), nullable=True)


class ResourceAvailability(Base):
    __tablename__ = "resource_availability"

    id = Column(Integer, primary_key=True, index=True)
    resource_type = Column(String(20), nullable=False, index=True)  # "faculty" | "room" | "lab"
    resource_name = Column(String(100), nullable=False, index=True)
    start_time = Column(String(5), nullable=False)  # "HH:MM"
    end_time = Column(String(5), nullable=False)    # "HH:MM"
    entry_type = Column(String(20), nullable=False, default="free")  # "free" | "unavailable"
    note = Column(String(200), nullable=True)


class TimetableEntry(Base):
    __tablename__ = "timetable_entries"

    id = Column(Integer, primary_key=True, index=True)
    entry_code = Column(String(30), unique=True, nullable=False, index=True)  # e.g. TT-001
    class_name = Column(String(40), nullable=False, index=True)
    subject = Column(String(100), nullable=False)
    faculty_name = Column(String(100), nullable=False, index=True)
    room_name = Column(String(100), nullable=False, index=True)
    room_type = Column(String(30), nullable=False, default="classroom")  # "classroom" | "lab"
    is_lab = Column(Boolean, nullable=False, default=False)
    start_time = Column(String(5), nullable=False)  # "HH:MM"
    end_time = Column(String(5), nullable=False)    # "HH:MM"

    # Original baseline assignment (never overwritten during updates)
    original_faculty_name = Column(String(100), nullable=False)
    original_room_name = Column(String(100), nullable=False)
    original_start_time = Column(String(5), nullable=False)
    original_end_time = Column(String(5), nullable=False)

    # Status tracking: "original" | "affected" | "rescheduled" | "unresolved"
    status = Column(String(25), nullable=False, default="original")
    modification_reason = Column(Text, nullable=True)
    last_disruption_id = Column(Integer, ForeignKey("disruptions.id"), nullable=True)
    updated_at = Column(DateTime(timezone=True), default=utc_now, onupdate=utc_now)


class Disruption(Base):
    __tablename__ = "disruptions"

    id = Column(Integer, primary_key=True, index=True)
    code = Column(String(30), unique=True, nullable=False, index=True)  # e.g. INC-001
    raw_message = Column(Text, nullable=False)
    resource_type = Column(String(20), nullable=False)  # "teacher" | "room" | "lab"
    resource_name = Column(String(100), nullable=False)
    disruption_type = Column(String(40), nullable=False, default="unavailable")
    start_time = Column(String(5), nullable=False)  # "HH:MM"
    end_time = Column(String(5), nullable=False)    # "HH:MM"
    scope = Column(String(30), nullable=False, default="today")
    status = Column(String(25), nullable=False, default="applied")  # "applied" | "unresolved" | "reverted"
    summary = Column(Text, nullable=True)
    validation_outcome = Column(String(40), nullable=False, default="pending")
    affected_classes_json = Column(Text, nullable=False, default="[]")
    selected_plan_json = Column(Text, nullable=True)
    created_at = Column(DateTime(timezone=True), default=utc_now)

    changes = relationship("ScheduleChange", back_populates="disruption")
    notifications = relationship("StudentNotification", back_populates="disruption")


class ScheduleVersion(Base):
    __tablename__ = "schedule_versions"

    id = Column(Integer, primary_key=True, index=True)
    version_number = Column(Integer, unique=True, nullable=False, index=True)
    label = Column(String(120), nullable=False)
    description = Column(Text, nullable=True)
    disruption_id = Column(Integer, ForeignKey("disruptions.id"), nullable=True)
    snapshot_json = Column(Text, nullable=False)  # Full serialized list of TimetableEntry states
    active_disruption_ids_json = Column(Text, nullable=False, default="[]")
    is_current = Column(Boolean, nullable=False, default=False)
    created_at = Column(DateTime(timezone=True), default=utc_now)


class ScheduleChange(Base):
    __tablename__ = "schedule_changes"

    id = Column(Integer, primary_key=True, index=True)
    disruption_id = Column(Integer, ForeignKey("disruptions.id"), nullable=True)
    version_id = Column(Integer, ForeignKey("schedule_versions.id"), nullable=False)
    entry_code = Column(String(30), nullable=False)
    class_name = Column(String(40), nullable=False)
    subject = Column(String(100), nullable=False)
    before_json = Column(Text, nullable=False)
    after_json = Column(Text, nullable=False)
    reason = Column(Text, nullable=False)
    validation_passed = Column(Boolean, nullable=False, default=True)
    created_at = Column(DateTime(timezone=True), default=utc_now)

    disruption = relationship("Disruption", back_populates="changes")


class StudentNotification(Base):
    __tablename__ = "student_notifications"

    id = Column(Integer, primary_key=True, index=True)
    disruption_id = Column(Integer, ForeignKey("disruptions.id"), nullable=True)
    class_name = Column(String(40), nullable=False)
    subject = Column(String(100), nullable=False)
    time_slot = Column(String(40), nullable=False)
    message = Column(Text, nullable=False)
    source = Column(String(20), nullable=False, default="gemini")  # "gemini" | "template"
    created_at = Column(DateTime(timezone=True), default=utc_now)

    disruption = relationship("Disruption", back_populates="notifications")
