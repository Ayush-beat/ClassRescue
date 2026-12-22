from __future__ import annotations

from datetime import datetime
from typing import Literal, Optional

from pydantic import BaseModel, Field, field_validator

from .time_utils import normalize_time_str


# ---------------------------------------------------------------------------
# AI Natural Language Extraction Schema
# ---------------------------------------------------------------------------

class ExtractedDisruption(BaseModel):
    resource_type: Optional[Literal["teacher", "room", "lab"]] = None
    resource_name: Optional[str] = None
    disruption_type: Literal["unavailable", "relocate", "delay", "unknown"] = "unavailable"
    start_time: Optional[str] = None
    end_time: Optional[str] = None
    scope: Literal["today", "period", "tomorrow", "unknown"] = "today"
    requires_clarification: bool = False
    clarification_question: Optional[str] = None
    confidence: float = Field(default=0.9, ge=0.0, le=1.0)
    interpreted_summary: Optional[str] = None

    @field_validator("start_time", "end_time", mode="before")
    @classmethod
    def validate_optional_time(cls, value):
        if value is None or (isinstance(value, str) and not value.strip()):
            return None
        return normalize_time_str(str(value))


class ResolvedDisruption(BaseModel):
    raw_message: str
    resource_type: Literal["teacher", "room", "lab"]
    resource_name: str
    disruption_type: str = "unavailable"
    start_time: str  # "HH:MM"
    end_time: str    # "HH:MM"
    scope: str = "today"
    interpreted_summary: str


# ---------------------------------------------------------------------------
# Timetable & Resources
# ---------------------------------------------------------------------------

class TimetableEntryOut(BaseModel):
    id: int
    entry_code: str
    class_name: str
    subject: str
    faculty_name: str
    room_name: str
    room_type: str
    is_lab: bool
    start_time: str
    end_time: str
    slot_label: str
    slot_compact: str
    original_faculty_name: str
    original_room_name: str
    original_start_time: str
    original_end_time: str
    original_slot_label: str
    status: str  # "original" | "affected" | "rescheduled" | "unresolved"
    modification_reason: Optional[str] = None
    last_disruption_id: Optional[int] = None
    is_modified: bool = False


class AvailabilityWindowOut(BaseModel):
    id: int
    resource_type: str
    resource_name: str
    start_time: str
    end_time: str
    slot_label: str
    note: Optional[str] = None


class FacultyResourceOut(BaseModel):
    name: str
    department: str
    declared_free_windows: list[str]
    effective_free_windows: list[str]
    assigned_entries: list[TimetableEntryOut]
    blocked_windows: list[str]
    status: str  # "available" | "busy" | "unavailable"


class RoomResourceOut(BaseModel):
    name: str
    room_type: str  # "classroom" | "lab"
    capacity: Optional[int] = None
    declared_free_windows: list[str]
    effective_free_windows: list[str]
    assigned_entries: list[TimetableEntryOut]
    blocked_windows: list[str]
    status: str  # "available" | "busy" | "unavailable"


class ResourcesResponse(BaseModel):
    faculty: list[FacultyResourceOut]
    rooms: list[RoomResourceOut]
    labs: list[RoomResourceOut]
    raw_availability: list[AvailabilityWindowOut]


class ResourceAvailabilityCreate(BaseModel):
    resource_type: Literal["faculty", "room", "lab"]
    resource_name: str = Field(..., min_length=1, max_length=100)
    start_time: str
    end_time: str
    note: Optional[str] = None

    @field_validator("start_time", "end_time")
    @classmethod
    def norm_time(cls, v: str) -> str:
        return normalize_time_str(v)


# ---------------------------------------------------------------------------
# Scheduling Engine Proposals, Validation & Impact
# ---------------------------------------------------------------------------

class EntryChangeProposal(BaseModel):
    entry_code: str
    class_name: str
    subject: str
    is_lab: bool
    before_faculty: str
    before_room: str
    before_start_time: str
    before_end_time: str
    before_slot_label: str
    after_faculty: str
    after_room: str
    after_start_time: str
    after_end_time: str
    after_slot_label: str
    changed_fields: list[str]
    change_count: int
    evidence: list[str]
    reason: str
    was_previously_modified: bool = False


class ValidationCheck(BaseModel):
    check_name: str
    passed: bool
    detail: str


class RejectedCandidate(BaseModel):
    resource_or_slot: str
    for_entry: str
    reason: str


class ImpactSummary(BaseModel):
    affected_classes_count: int
    affected_classes: list[str]
    affected_subjects: list[str]
    affected_faculty: list[str]
    affected_rooms: list[str]
    total_entries_changed: int
    total_field_changes: int
    previously_modified_repaired: int
    summary_text: str


class ResolutionAlternative(BaseModel):
    alternative_id: str
    label: str
    is_recommended: bool = False
    score: int
    changes: list[EntryChangeProposal]
    total_entries_changed: int
    total_field_changes: int
    validation_passed: bool
    validation_checks: list[ValidationCheck]
    explanation: str
    ai_explanation: Optional[str] = None
    rejected_alternatives: list[RejectedCandidate]
    impact: ImpactSummary
    proposed_timetable: list[dict]


class NoSolutionInfo(BaseModel):
    entry_code: str
    class_name: str
    subject: str
    time_slot: str
    reason: str
    blocking_constraints: list[str]
    next_steps: list[str]


class AnalyseRequest(BaseModel):
    message: str = Field(..., min_length=2, max_length=1000)


class SimulateRequest(BaseModel):
    message: Optional[str] = None
    disruption: Optional[ResolvedDisruption] = None
    alternative_id: Optional[str] = None


class ApplyRequest(BaseModel):
    disruption: ResolvedDisruption
    alternative: ResolutionAlternative
    generate_ai_notice: bool = True


class AnalyseResponse(BaseModel):
    status: Literal[
        "resolved",
        "no_solution",
        "needs_clarification",
        "no_affected_classes",
        "config_error",
    ]
    raw_message: str
    extracted: Optional[ExtractedDisruption] = None
    resolved_disruption: Optional[ResolvedDisruption] = None
    clarification_question: Optional[str] = None
    affected_entries: list[TimetableEntryOut] = []
    alternatives: list[ResolutionAlternative] = []
    rejected_candidates: list[RejectedCandidate] = []
    no_solution_details: list[NoSolutionInfo] = []
    impact: Optional[ImpactSummary] = None
    active_disruption_count: int = 0
    current_version: int = 1
    message: Optional[str] = None


class ApplyResponse(BaseModel):
    success: bool
    disruption_code: str
    version_number: int
    timetable: list[TimetableEntryOut]
    validation_checks: list[ValidationCheck]
    notifications: list["StudentNotificationOut"]
    impact: ImpactSummary
    message: str


# ---------------------------------------------------------------------------
# History, Versions & Notifications
# ---------------------------------------------------------------------------

class ScheduleChangeOut(BaseModel):
    id: int
    entry_code: str
    class_name: str
    subject: str
    before: dict
    after: dict
    reason: str
    validation_passed: bool
    created_at: datetime


class DisruptionHistoryOut(BaseModel):
    id: int
    code: str
    raw_message: str
    resource_type: str
    resource_name: str
    disruption_type: str
    start_time: str
    end_time: str
    slot_label: str
    scope: str
    status: str
    summary: Optional[str]
    validation_outcome: str
    affected_classes: list[dict]
    changes: list[ScheduleChangeOut]
    created_at: datetime


class ScheduleVersionOut(BaseModel):
    id: int
    version_number: int
    label: str
    description: Optional[str]
    disruption_id: Optional[int]
    is_current: bool
    entry_count: int
    modified_count: int
    snapshot: list[dict]
    created_at: datetime


class StudentNotificationOut(BaseModel):
    id: int
    disruption_id: Optional[int]
    disruption_code: Optional[str] = None
    class_name: str
    subject: str
    time_slot: str
    message: str
    source: str
    created_at: datetime


class GenerateNotificationRequest(BaseModel):
    disruption_id: Optional[int] = None
    entry_code: Optional[str] = None
    regenerate: bool = False


class RestoreVersionRequest(BaseModel):
    version_number: int


class ScheduleQueryRequest(BaseModel):
    question: str = Field(..., min_length=2, max_length=500)


class ScheduleQueryResponse(BaseModel):
    question: str
    answer: str
    source: str
    facts_used: list[str] = []


class DashboardStats(BaseModel):
    total_lectures: int
    active_disruptions: int
    available_faculty: int
    total_faculty: int
    available_rooms: int
    total_rooms: int
    rescheduled_lectures: int
    unresolved_conflicts: int
    current_version: int
    gemini_configured: bool
    gemini_model: str


class HealthResponse(BaseModel):
    status: str
    app: str
    gemini_configured: bool
    gemini_model: str
    current_version: int
    timetable_entries: int
    active_disruptions: int


class AssignmentValidationRequest(BaseModel):
    entry_code: str
    faculty_name: str
    room_name: str
    start_time: str
    end_time: str

    @field_validator("start_time", "end_time")
    @classmethod
    def norm_time(cls, v: str) -> str:
        return normalize_time_str(v)


class AssignmentValidationResponse(BaseModel):
    valid: bool
    checks: list[ValidationCheck]
    conflicts: list[str]


ApplyResponse.model_rebuild()
