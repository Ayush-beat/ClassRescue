from __future__ import annotations

import copy
import json
from dataclasses import dataclass
from typing import Optional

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
from .schemas import (
    EntryChangeProposal,
    ImpactSummary,
    NoSolutionInfo,
    RejectedCandidate,
    ResolutionAlternative,
    ResolvedDisruption,
    ValidationCheck,
)
from .seed import serialize_entry
from .time_utils import (
    format_slot_label,
    interval_contains,
    intervals_overlap,
    minutes_to_hhmm,
    parse_time_to_minutes,
)


@dataclass(frozen=True)
class BlockedWindow:
    resource_type: str  # "faculty" | "room" | "lab"
    resource_name: str
    start_time: str
    end_time: str
    source_code: str = "NEW"
    reason: str = "Unavailable"


def _normalize_resource_type(rt: str) -> str:
    lower = rt.strip().lower()
    if lower in ("teacher", "faculty", "professor", "staff"):
        return "faculty"
    if lower in ("lab", "laboratory"):
        return "lab"
    return "room"


def _names_match(a: str, b: str) -> bool:
    return a.strip().lower() == b.strip().lower()


def _rooms_match(a: str, b: str) -> bool:
    def canon(s: str) -> str:
        c = s.strip().lower()
        if c.startswith("room "):
            c = c[5:].strip()
        return c

    return canon(a) == canon(b)


def _resource_matches(resource_type: str, a: str, b: str) -> bool:
    if resource_type in ("room", "lab"):
        return _rooms_match(a, b)
    return _names_match(a, b)


def is_blocked(
    resource_type: str,
    resource_name: str,
    start_time: str,
    end_time: str,
    blocked_windows: list[BlockedWindow],
) -> Optional[BlockedWindow]:
    norm_type = _normalize_resource_type(resource_type)
    for bw in blocked_windows:
        bw_type = _normalize_resource_type(bw.resource_type)
        # "room" and "lab" both identify physical rooms
        same_kind = (
            bw_type == norm_type
            or (bw_type in ("room", "lab") and norm_type in ("room", "lab"))
        )
        if not same_kind:
            continue
        if _resource_matches(bw_type, bw.resource_name, resource_name):
            if intervals_overlap(start_time, end_time, bw.start_time, bw.end_time):
                return bw
    return None


def derive_candidate_slots(
    entries: list[dict], availability: list[dict], duration_minutes: int = 60
) -> list[tuple[str, str]]:
    """Derive discrete schedule slots purely from existing entries and declared availability."""
    points: set[int] = set()
    for e in entries:
        points.add(parse_time_to_minutes(e["start_time"]))
        points.add(parse_time_to_minutes(e["end_time"]))
    for a in availability:
        points.add(parse_time_to_minutes(a["start_time"]))
        points.add(parse_time_to_minutes(a["end_time"]))

    if not points:
        return []

    min_t = min(points)
    max_t = max(points)

    # Collect exact slot boundaries (union of entry slots + hourly steps across day bounds)
    slots: set[tuple[str, str]] = set()
    for e in entries:
        dur = parse_time_to_minutes(e["end_time"]) - parse_time_to_minutes(e["start_time"])
        if dur == duration_minutes:
            slots.add((e["start_time"], e["end_time"]))

    cursor = min_t
    while cursor + duration_minutes <= max_t:
        slots.add((minutes_to_hhmm(cursor), minutes_to_hhmm(cursor + duration_minutes)))
        cursor += 60 if duration_minutes >= 60 else duration_minutes

    return sorted(slots, key=lambda s: (parse_time_to_minutes(s[0]), parse_time_to_minutes(s[1])))


def identify_affected_classes(
    entries: list[dict], disruption: ResolvedDisruption
) -> list[dict]:
    """Identify all timetable entries in the current schedule impacted by the disruption."""
    norm_type = _normalize_resource_type(disruption.resource_type)
    affected: list[dict] = []
    for entry in entries:
        if not intervals_overlap(
            entry["start_time"],
            entry["end_time"],
            disruption.start_time,
            disruption.end_time,
        ):
            continue
        if norm_type == "faculty" and _names_match(
            entry["faculty_name"], disruption.resource_name
        ):
            affected.append(entry)
        elif norm_type in ("room", "lab") and _rooms_match(
            entry["room_name"], disruption.resource_name
        ):
            affected.append(entry)
    return sorted(
        affected,
        key=lambda e: (parse_time_to_minutes(e["start_time"]), e["class_name"]),
    )


def validate_faculty_availability(
    faculty_name: str,
    start_time: str,
    end_time: str,
    availability: list[dict],
    original_entry: Optional[dict],
    blocked_windows: list[BlockedWindow],
) -> tuple[bool, str]:
    bw = is_blocked("faculty", faculty_name, start_time, end_time, blocked_windows)
    if bw:
        return (
            False,
            f"{faculty_name} is unavailable during {format_slot_label(bw.start_time, bw.end_time)} ({bw.reason}).",
        )

    # Retaining the same faculty at the exact same time slot is valid if not blocked
    if (
        original_entry
        and _names_match(original_entry["faculty_name"], faculty_name)
        and original_entry["start_time"] == start_time
        and original_entry["end_time"] == end_time
    ):
        return (
            True,
            f"{faculty_name} is already assigned to this lecture at {format_slot_label(start_time, end_time)} and remains available.",
        )

    # Otherwise, MUST be covered by an explicitly declared free period
    matching_windows = [
        a
        for a in availability
        if _normalize_resource_type(a["resource_type"]) == "faculty"
        and _names_match(a["resource_name"], faculty_name)
    ]
    for win in matching_windows:
        if interval_contains(win["start_time"], win["end_time"], start_time, end_time):
            return (
                True,
                f"{faculty_name} is listed as free during {format_slot_label(win['start_time'], win['end_time'])}.",
            )

    if matching_windows:
        listed = ", ".join(
            format_slot_label(w["start_time"], w["end_time"]) for w in matching_windows
        )
        return (
            False,
            f"{faculty_name} is only listed as free during {listed}, not {format_slot_label(start_time, end_time)}.",
        )
    return (
        False,
        f"{faculty_name} has no explicitly listed free period covering {format_slot_label(start_time, end_time)}.",
    )


def validate_room_availability(
    room_name: str,
    room_type: str,
    is_lab_required: bool,
    start_time: str,
    end_time: str,
    availability: list[dict],
    original_entry: Optional[dict],
    blocked_windows: list[BlockedWindow],
) -> tuple[bool, str]:
    if is_lab_required and room_type != "lab":
        return (
            False,
            f"Room {room_name} is an ordinary classroom and cannot host a laboratory session.",
        )

    bw = is_blocked(room_type, room_name, start_time, end_time, blocked_windows)
    if bw:
        return (
            False,
            f"{room_name} is unavailable during {format_slot_label(bw.start_time, bw.end_time)} ({bw.reason}).",
        )

    # Retaining the same room at the exact same time slot is valid if not blocked
    if (
        original_entry
        and _rooms_match(original_entry["room_name"], room_name)
        and original_entry["start_time"] == start_time
        and original_entry["end_time"] == end_time
    ):
        return (
            True,
            f"{room_name} is already assigned to this lecture at {format_slot_label(start_time, end_time)} and remains available.",
        )

    matching_windows = [
        a
        for a in availability
        if _normalize_resource_type(a["resource_type"]) in ("room", "lab")
        and _rooms_match(a["resource_name"], room_name)
    ]
    for win in matching_windows:
        if interval_contains(win["start_time"], win["end_time"], start_time, end_time):
            return (
                True,
                f"{room_name} ({room_type}) is listed as free during {format_slot_label(win['start_time'], win['end_time'])}.",
            )

    if matching_windows:
        listed = ", ".join(
            format_slot_label(w["start_time"], w["end_time"]) for w in matching_windows
        )
        return (
            False,
            f"{room_name} is only listed as available during {listed}, not {format_slot_label(start_time, end_time)}.",
        )
    return (
        False,
        f"{room_name} has no explicitly listed free period covering {format_slot_label(start_time, end_time)}.",
    )


def validate_teacher_conflicts(
    schedule: list[dict],
    entry_code: str,
    faculty_name: str,
    start_time: str,
    end_time: str,
) -> tuple[bool, Optional[str]]:
    for other in schedule:
        if other["entry_code"] == entry_code:
            continue
        if _names_match(other["faculty_name"], faculty_name) and intervals_overlap(
            other["start_time"], other["end_time"], start_time, end_time
        ):
            return (
                False,
                f"Faculty conflict: {faculty_name} is already teaching {other['class_name']} {other['subject']} ({format_slot_label(other['start_time'], other['end_time'])}).",
            )
    return (True, None)


def validate_class_conflicts(
    schedule: list[dict],
    entry_code: str,
    class_name: str,
    start_time: str,
    end_time: str,
) -> tuple[bool, Optional[str]]:
    for other in schedule:
        if other["entry_code"] == entry_code:
            continue
        if other["class_name"].strip().lower() == class_name.strip().lower() and intervals_overlap(
            other["start_time"], other["end_time"], start_time, end_time
        ):
            return (
                False,
                f"Class conflict: {class_name} already has {other['subject']} ({format_slot_label(other['start_time'], other['end_time'])}).",
            )
    return (True, None)


def validate_room_conflicts(
    schedule: list[dict],
    entry_code: str,
    room_name: str,
    start_time: str,
    end_time: str,
) -> tuple[bool, Optional[str]]:
    for other in schedule:
        if other["entry_code"] == entry_code:
            continue
        if _rooms_match(other["room_name"], room_name) and intervals_overlap(
            other["start_time"], other["end_time"], start_time, end_time
        ):
            return (
                False,
                f"Room conflict: {room_name} is already occupied by {other['class_name']} {other['subject']} ({format_slot_label(other['start_time'], other['end_time'])}).",
            )
    return (True, None)


def find_available_faculty(
    schedule: list[dict],
    all_faculty: list[dict],
    availability: list[dict],
    blocked_windows: list[BlockedWindow],
    target_entry: dict,
    start_time: str,
    end_time: str,
) -> tuple[list[tuple[str, str]], list[RejectedCandidate]]:
    valid: list[tuple[str, str]] = []
    rejected: list[RejectedCandidate] = []
    label = f"{target_entry['class_name']} {target_entry['subject']} ({format_slot_label(start_time, end_time)})"

    for fac in all_faculty:
        name = fac["name"]
        eligible = fac.get("eligible_subjects") or []
        is_same_assigned = (
            _names_match(target_entry["faculty_name"], name)
            and target_entry["start_time"] == start_time
            and target_entry["end_time"] == end_time
        )
        if eligible and not is_same_assigned:
            subj_lower = target_entry["subject"].strip().lower()
            subj_ok = any(
                s.strip().lower() == subj_lower
                or s.strip().lower() in subj_lower
                or subj_lower in s.strip().lower()
                for s in eligible
                if s.strip()
            )
            if not subj_ok:
                rejected.append(
                    RejectedCandidate(
                        resource_or_slot=f"Faculty {name} @ {format_slot_label(start_time, end_time)}",
                        for_entry=label,
                        reason=f"{name}'s eligible subjects ({', '.join(eligible)}) do not include {target_entry['subject']}.",
                    )
                )
                continue

        ok_avail, avail_msg = validate_faculty_availability(
            name, start_time, end_time, availability, target_entry, blocked_windows
        )
        if not ok_avail:
            rejected.append(
                RejectedCandidate(resource_or_slot=f"Faculty {name} @ {format_slot_label(start_time, end_time)}", for_entry=label, reason=avail_msg)
            )
            continue

        ok_clash, clash_msg = validate_teacher_conflicts(
            schedule, target_entry["entry_code"], name, start_time, end_time
        )
        if not ok_clash:
            rejected.append(
                RejectedCandidate(resource_or_slot=f"Faculty {name} @ {format_slot_label(start_time, end_time)}", for_entry=label, reason=clash_msg or "Already teaching.")
            )
            continue

        valid.append((name, avail_msg))
    return valid, rejected


def find_available_rooms(
    schedule: list[dict],
    all_rooms: list[dict],
    availability: list[dict],
    blocked_windows: list[BlockedWindow],
    target_entry: dict,
    start_time: str,
    end_time: str,
) -> tuple[list[tuple[dict, str]], list[RejectedCandidate]]:
    valid: list[tuple[dict, str]] = []
    rejected: list[RejectedCandidate] = []
    label = f"{target_entry['class_name']} {target_entry['subject']} ({format_slot_label(start_time, end_time)})"

    for room in all_rooms:
        name = room["name"]
        r_type = room["room_type"]
        ok_avail, avail_msg = validate_room_availability(
            name,
            r_type,
            target_entry["is_lab"],
            start_time,
            end_time,
            availability,
            target_entry,
            blocked_windows,
        )
        if not ok_avail:
            rejected.append(
                RejectedCandidate(resource_or_slot=f"{name} ({r_type}) @ {format_slot_label(start_time, end_time)}", for_entry=label, reason=avail_msg)
            )
            continue

        ok_clash, clash_msg = validate_room_conflicts(
            schedule, target_entry["entry_code"], name, start_time, end_time
        )
        if not ok_clash:
            rejected.append(
                RejectedCandidate(resource_or_slot=f"{name} ({r_type}) @ {format_slot_label(start_time, end_time)}", for_entry=label, reason=clash_msg or "Room occupied.")
            )
            continue

        valid.append((room, avail_msg))
    return valid, rejected


def validate_full_schedule(
    proposed_schedule: list[dict],
    original_schedule_map: dict[str, dict],
    rooms_map: dict[str, dict],
    availability: list[dict],
    blocked_windows: list[BlockedWindow],
) -> tuple[bool, list[ValidationCheck]]:
    """Independently verify every hard constraint across the entire proposed timetable."""
    checks: list[ValidationCheck] = []

    teacher_clashes: list[str] = []
    class_clashes: list[str] = []
    room_clashes: list[str] = []
    lab_issues: list[str] = []
    avail_issues: list[str] = []

    n = len(proposed_schedule)
    for i in range(n):
        a = proposed_schedule[i]
        room_info = rooms_map.get(a["room_name"].strip().lower())
        r_type = room_info["room_type"] if room_info else a.get("room_type", "classroom")

        if a.get("is_lab") and r_type != "lab":
            lab_issues.append(
                f"{a['class_name']} {a['subject']} is assigned to non-lab room {a['room_name']}."
            )

        orig = original_schedule_map.get(a["entry_code"])
        ok_f, f_msg = validate_faculty_availability(
            a["faculty_name"], a["start_time"], a["end_time"], availability, orig, blocked_windows
        )
        if not ok_f:
            avail_issues.append(f"{a['class_name']} {a['subject']}: {f_msg}")

        ok_r, r_msg = validate_room_availability(
            a["room_name"],
            r_type,
            bool(a.get("is_lab")),
            a["start_time"],
            a["end_time"],
            availability,
            orig,
            blocked_windows,
        )
        if not ok_r:
            avail_issues.append(f"{a['class_name']} {a['subject']}: {r_msg}")

        for j in range(i + 1, n):
            b = proposed_schedule[j]
            if not intervals_overlap(a["start_time"], a["end_time"], b["start_time"], b["end_time"]):
                continue
            slot = format_slot_label(a["start_time"], a["end_time"])
            if _names_match(a["faculty_name"], b["faculty_name"]):
                teacher_clashes.append(
                    f"{a['faculty_name']} double-booked at {slot}: {a['class_name']} {a['subject']} & {b['class_name']} {b['subject']}."
                )
            if a["class_name"].strip().lower() == b["class_name"].strip().lower():
                class_clashes.append(
                    f"{a['class_name']} double-booked at {slot}: {a['subject']} & {b['subject']}."
                )
            if _rooms_match(a["room_name"], b["room_name"]):
                room_clashes.append(
                    f"{a['room_name']} double-booked at {slot}: {a['class_name']} {a['subject']} & {b['class_name']} {b['subject']}."
                )

    checks.append(
        ValidationCheck(
            check_name="No Faculty Conflicts",
            passed=len(teacher_clashes) == 0,
            detail="Zero overlapping faculty assignments detected."
            if not teacher_clashes
            else "; ".join(teacher_clashes),
        )
    )
    checks.append(
        ValidationCheck(
            check_name="No Class Conflicts",
            passed=len(class_clashes) == 0,
            detail="Zero overlapping student class lectures detected."
            if not class_clashes
            else "; ".join(class_clashes),
        )
    )
    checks.append(
        ValidationCheck(
            check_name="No Room Conflicts",
            passed=len(room_clashes) == 0,
            detail="Zero overlapping room bookings detected."
            if not room_clashes
            else "; ".join(room_clashes),
        )
    )
    checks.append(
        ValidationCheck(
            check_name="Laboratory Compatibility",
            passed=len(lab_issues) == 0,
            detail="All practical/lab sessions are assigned to valid laboratories."
            if not lab_issues
            else "; ".join(lab_issues),
        )
    )
    checks.append(
        ValidationCheck(
            check_name="Resource Availability Verified",
            passed=len(avail_issues) == 0,
            detail="All assigned faculty and rooms are verified available and unaffected by active disruptions."
            if not avail_issues
            else "; ".join(avail_issues),
        )
    )

    all_passed = all(c.passed for c in checks)
    return all_passed, checks


def calculate_schedule_impact(
    affected_entries: list[dict],
    changes: list[EntryChangeProposal],
) -> ImpactSummary:
    affected_classes = sorted({e["class_name"] for e in affected_entries})
    affected_subjects = sorted({f"{e['class_name']} {e['subject']}" for e in affected_entries})
    affected_faculty = sorted({e["faculty_name"] for e in affected_entries})
    affected_rooms = sorted({e["room_name"] for e in affected_entries})
    total_field_changes = sum(c.change_count for c in changes)
    repaired = sum(1 for e in affected_entries if e.get("status") == "rescheduled")

    if not changes:
        summary = (
            f"{len(affected_entries)} lecture(s) affected across {len(affected_classes)} "
            f"class(es) ({', '.join(affected_classes)})."
        )
    else:
        summary = (
            f"{len(affected_entries)} affected lecture(s) resolved with {len(changes)} "
            f"timetable entry change(s) ({total_field_changes} field adjustment(s))."
        )
        if repaired > 0:
            summary += f" Repaired {repaired} previously modified lecture(s)."

    return ImpactSummary(
        affected_classes_count=len(affected_classes),
        affected_classes=affected_classes,
        affected_subjects=affected_subjects,
        affected_faculty=affected_faculty,
        affected_rooms=affected_rooms,
        total_entries_changed=len(changes),
        total_field_changes=total_field_changes,
        previously_modified_repaired=repaired,
        summary_text=summary,
    )


def _score_candidate(
    entry: dict,
    new_faculty: str,
    new_room: str,
    new_start: str,
    new_end: str,
    faculty_load: dict[str, int],
) -> tuple[int, list[str]]:
    changed: list[str] = []
    score = 100

    if not _names_match(new_faculty, entry["faculty_name"]):
        changed.append("faculty")
        score -= 10
        # Slight preference for faculty with lighter teaching load (lower cascade risk)
        load = faculty_load.get(new_faculty.lower(), 0)
        score -= load * 2
    if not _rooms_match(new_room, entry["room_name"]):
        changed.append("room")
        score -= 12
    if new_start != entry["start_time"] or new_end != entry["end_time"]:
        changed.append("time")
        score -= 22

    # Reward keeping existing non-disrupted components
    if len(changed) == 1:
        score += 15
    elif len(changed) == 2:
        score += 5

    return score, changed


def _generate_entry_candidates(
    entry: dict,
    schedule_without_entry: list[dict],
    all_faculty: list[dict],
    all_rooms: list[dict],
    availability: list[dict],
    candidate_slots: list[tuple[str, str]],
    blocked_windows: list[BlockedWindow],
    faculty_load: dict[str, int],
) -> tuple[list[dict], list[RejectedCandidate]]:
    options: list[dict] = []
    rejected: list[RejectedCandidate] = []
    seen_rejected: set[tuple[str, str]] = set()

    def add_rejected(items: list[RejectedCandidate]):
        for r in items:
            key = (r.resource_or_slot, r.for_entry)
            if key not in seen_rejected:
                seen_rejected.add(key)
                rejected.append(r)

    orig_slot = (entry["start_time"], entry["end_time"])
    dur = parse_time_to_minutes(entry["end_time"]) - parse_time_to_minutes(entry["start_time"])
    ordered_slots = [orig_slot] + [
        s
        for s in candidate_slots
        if s != orig_slot
        and (parse_time_to_minutes(s[1]) - parse_time_to_minutes(s[0])) == dur
    ]

    for start_t, end_t in ordered_slots:
        label = f"{entry['class_name']} {entry['subject']} ({format_slot_label(start_t, end_t)})"
        # Check class conflict first
        ok_cls, cls_msg = validate_class_conflicts(
            schedule_without_entry, entry["entry_code"], entry["class_name"], start_t, end_t
        )
        if not ok_cls:
            add_rejected(
                [
                    RejectedCandidate(
                        resource_or_slot=f"Time slot {format_slot_label(start_t, end_t)}",
                        for_entry=label,
                        reason=cls_msg or "Class already busy.",
                    )
                ]
            )
            continue

        valid_fac, rej_fac = find_available_faculty(
            schedule_without_entry,
            all_faculty,
            availability,
            blocked_windows,
            entry,
            start_t,
            end_t,
        )
        valid_rooms, rej_rooms = find_available_rooms(
            schedule_without_entry,
            all_rooms,
            availability,
            blocked_windows,
            entry,
            start_t,
            end_t,
        )

        # Keep informative rejections (prioritize original slot & lab compatibility & partial availability)
        if start_t == orig_slot[0] and end_t == orig_slot[1]:
            add_rejected(rej_fac)
            add_rejected(rej_rooms)
        else:
            for rr in rej_rooms:
                if "cannot host a laboratory" in rr.reason or "only listed as available" in rr.reason:
                    add_rejected([rr])

        for fac_name, fac_evidence in valid_fac:
            for room_obj, room_evidence in valid_rooms:
                score, changed_fields = _score_candidate(
                    entry,
                    fac_name,
                    room_obj["name"],
                    start_t,
                    end_t,
                    faculty_load,
                )
                if not changed_fields:
                    # Must actually change something if disrupted
                    continue
                options.append(
                    {
                        "entry_code": entry["entry_code"],
                        "faculty_name": fac_name,
                        "room_name": room_obj["name"],
                        "room_type": room_obj["room_type"],
                        "start_time": start_t,
                        "end_time": end_t,
                        "score": score,
                        "changed_fields": changed_fields,
                        "evidence": [fac_evidence, room_evidence],
                        "load": faculty_load.get(fac_name.lower(), 0),
                    }
                )

    options.sort(key=lambda o: (-o["score"], len(o["changed_fields"]), o["load"], o["start_time"], o["faculty_name"], o["room_name"]))
    return options, rejected


def generate_alternatives(
    entries: list[dict],
    all_faculty: list[dict],
    all_rooms: list[dict],
    availability: list[dict],
    active_disruptions: list[BlockedWindow],
    new_disruption: ResolvedDisruption,
    max_alternatives: int = 3,
) -> tuple[list[dict], list[ResolutionAlternative], list[RejectedCandidate], list[NoSolutionInfo]]:
    """
    Deterministic multi-alternative scheduling engine.
    Returns (affected_entries, alternatives, rejected_candidates, no_solution_details).
    """
    affected_entries = identify_affected_classes(entries, new_disruption)
    if not affected_entries:
        return [], [], [], []

    new_bw = BlockedWindow(
        resource_type=_normalize_resource_type(new_disruption.resource_type),
        resource_name=new_disruption.resource_name,
        start_time=new_disruption.start_time,
        end_time=new_disruption.end_time,
        source_code="NEW",
        reason=new_disruption.interpreted_summary,
    )
    all_blocked = list(active_disruptions) + [new_bw]

    affected_codes = {e["entry_code"] for e in affected_entries}
    unaffected_entries = [copy.deepcopy(e) for e in entries if e["entry_code"] not in affected_codes]
    original_map = {e["entry_code"]: copy.deepcopy(e) for e in entries}
    rooms_map = {r["name"].strip().lower(): r for r in all_rooms}
    candidate_slots = derive_candidate_slots(entries, availability)

    # Compute current faculty load excluding affected entries
    faculty_load: dict[str, int] = {}
    for e in unaffected_entries:
        key = e["faculty_name"].lower()
        faculty_load[key] = faculty_load.get(key, 0) + 1

    # Gather per-entry diagnostics for rejected candidates
    all_rejected: list[RejectedCandidate] = []
    seen_rej: set[tuple[str, str]] = set()

    def merge_rejected(items: list[RejectedCandidate]):
        for item in items:
            k = (item.resource_or_slot, item.for_entry)
            if k not in seen_rej:
                seen_rej.add(k)
                all_rejected.append(item)

    # Backtracking search to find up to 12 valid complete plans, then select top 3 distinct
    found_plans: list[tuple[int, list[dict]]] = []

    def backtrack(idx: int, current_schedule: list[dict], chosen: list[dict], total_score: int):
        if len(found_plans) >= 24:
            return
        if idx == len(affected_entries):
            found_plans.append((total_score, copy.deepcopy(chosen)))
            return

        entry = affected_entries[idx]
        opts, rej = _generate_entry_candidates(
            entry,
            current_schedule,
            all_faculty,
            all_rooms,
            availability,
            candidate_slots,
            all_blocked,
            faculty_load,
        )
        if idx == 0 or not opts:
            merge_rejected(rej)

        # Keep top branching choices per level for fast deterministic exploration
        for opt in opts[:8]:
            updated_entry = copy.deepcopy(entry)
            updated_entry["faculty_name"] = opt["faculty_name"]
            updated_entry["room_name"] = opt["room_name"]
            updated_entry["room_type"] = opt["room_type"]
            updated_entry["start_time"] = opt["start_time"]
            updated_entry["end_time"] = opt["end_time"]
            faculty_load[opt["faculty_name"].lower()] = (
                faculty_load.get(opt["faculty_name"].lower(), 0) + 1
            )
            backtrack(
                idx + 1,
                current_schedule + [updated_entry],
                chosen + [opt],
                total_score + opt["score"],
            )
            faculty_load[opt["faculty_name"].lower()] -= 1

    backtrack(0, unaffected_entries, [], 0)

    if not found_plans:
        # Build honest, grounded no-solution diagnostics per affected entry
        no_solutions: list[NoSolutionInfo] = []
        for entry in affected_entries:
            _, rej = _generate_entry_candidates(
                entry,
                unaffected_entries,
                all_faculty,
                all_rooms,
                availability,
                candidate_slots,
                all_blocked,
                faculty_load,
            )
            merge_rejected(rej)
            slot_label = format_slot_label(entry["start_time"], entry["end_time"])
            constraints: list[str] = []
            for r in rej[:8]:
                constraints.append(f"{r.resource_or_slot}: {r.reason}")
            if not constraints:
                constraints.append(
                    "No compatible faculty, room/lab, and time-slot combination satisfies all conflict rules."
                )

            steps = [
                "Check whether any faculty member has additional unrecorded free hours and update Resource Availability.",
                "Verify if a compatible classroom" + (" or laboratory" if entry["is_lab"] else "") + " can be freed during another slot.",
                "Consider postponing or combining this session manually with coordinator approval.",
            ]
            no_solutions.append(
                NoSolutionInfo(
                    entry_code=entry["entry_code"],
                    class_name=entry["class_name"],
                    subject=entry["subject"],
                    time_slot=slot_label,
                    reason=(
                        f"No valid conflict-free replacement exists for {entry['class_name']} "
                        f"{entry['subject']} ({slot_label}) under the supplied resource availability "
                        f"and active disruptions."
                    ),
                    blocking_constraints=constraints,
                    next_steps=steps,
                )
            )
        return affected_entries, [], all_rejected[:12], no_solutions

    # Deduplicate plans by assignment tuple and rank by minimal disruption score
    found_plans.sort(
        key=lambda p: (
            -p[0],
            sum(len(o["changed_fields"]) for o in p[1]),
        )
    )

    alternatives: list[ResolutionAlternative] = []
    seen_signatures: set[tuple] = set()

    for raw_score, plan in found_plans:
        sig = tuple(
            (o["entry_code"], o["faculty_name"], o["room_name"], o["start_time"], o["end_time"])
            for o in plan
        )
        if sig in seen_signatures:
            continue
        seen_signatures.add(sig)

        proposed_schedule = copy.deepcopy(unaffected_entries)
        proposals: list[EntryChangeProposal] = []
        plan_map = {o["entry_code"]: o for o in plan}

        for entry in affected_entries:
            opt = plan_map[entry["entry_code"]]
            updated = copy.deepcopy(entry)
            updated["faculty_name"] = opt["faculty_name"]
            updated["room_name"] = opt["room_name"]
            updated["room_type"] = opt["room_type"]
            updated["start_time"] = opt["start_time"]
            updated["end_time"] = opt["end_time"]
            updated["status"] = "rescheduled"
            proposed_schedule.append(updated)

            before_slot = format_slot_label(entry["start_time"], entry["end_time"])
            after_slot = format_slot_label(opt["start_time"], opt["end_time"])
            reason_parts = list(opt["evidence"])
            if opt["changed_fields"] == ["faculty"]:
                reason_text = (
                    f"{opt['faculty_name']} has been recommended because they are available "
                    f"during {after_slot}. Room {opt['room_name']} is already assigned to this "
                    f"lecture and remains available. No teacher, class, or room conflict was detected."
                )
            elif set(opt["changed_fields"]) == {"room"}:
                reason_text = (
                    f"Room {opt['room_name']} ({opt['room_type']}) is available during {after_slot} "
                    f"while keeping {opt['faculty_name']} and the original time slot unchanged. "
                    f"No conflicts detected."
                )
            else:
                reason_text = (
                    f"Moved {entry['class_name']} {entry['subject']} to {after_slot} in "
                    f"{opt['room_name']} with {opt['faculty_name']}. "
                    + " ".join(reason_parts)
                    + " Zero teacher, class, or room conflicts detected."
                )

            proposals.append(
                EntryChangeProposal(
                    entry_code=entry["entry_code"],
                    class_name=entry["class_name"],
                    subject=entry["subject"],
                    is_lab=bool(entry["is_lab"]),
                    before_faculty=entry["faculty_name"],
                    before_room=entry["room_name"],
                    before_start_time=entry["start_time"],
                    before_end_time=entry["end_time"],
                    before_slot_label=before_slot,
                    after_faculty=opt["faculty_name"],
                    after_room=opt["room_name"],
                    after_start_time=opt["start_time"],
                    after_end_time=opt["end_time"],
                    after_slot_label=after_slot,
                    changed_fields=opt["changed_fields"],
                    change_count=len(opt["changed_fields"]),
                    evidence=reason_parts,
                    reason=reason_text,
                    was_previously_modified=entry.get("status") == "rescheduled",
                )
            )

        # Independently validate the COMPLETE proposed schedule
        proposed_schedule.sort(
            key=lambda e: (parse_time_to_minutes(e["start_time"]), e["class_name"], e["entry_code"])
        )
        passed, checks = validate_full_schedule(
            proposed_schedule, original_map, rooms_map, availability, all_blocked
        )
        if not passed:
            continue

        impact = calculate_schedule_impact(affected_entries, proposals)
        alt_idx = len(alternatives) + 1
        is_best = alt_idx == 1

        if len(proposals) == 1:
            p = proposals[0]
            if p.changed_fields == ["faculty"]:
                label = f"Assign {p.after_faculty} (Keep {p.after_room})"
            elif p.changed_fields == ["room"]:
                label = f"Move to {p.after_room} (Keep {p.after_faculty})"
            else:
                label = f"Reschedule to {p.after_slot_label} in {p.after_room}"
        else:
            label = f"Recovery Plan {alt_idx} ({impact.total_field_changes} adjustments)"

        combined_explanation = " ".join(p.reason for p in proposals)
        if is_best and len(found_plans) > 1:
            combined_explanation += (
                f" Selected as recommended option because it requires only "
                f"{impact.total_field_changes} field change(s) with minimal disruption."
            )

        alternatives.append(
            ResolutionAlternative(
                alternative_id=f"ALT-{alt_idx}",
                label=label,
                is_recommended=is_best,
                score=raw_score,
                changes=proposals,
                total_entries_changed=len(proposals),
                total_field_changes=impact.total_field_changes,
                validation_passed=passed,
                validation_checks=checks,
                explanation=combined_explanation,
                rejected_alternatives=all_rejected[:8],
                impact=impact,
                proposed_timetable=proposed_schedule,
            )
        )

        if len(alternatives) >= max_alternatives:
            break

    return affected_entries, alternatives, all_rejected[:10], []


# ---------------------------------------------------------------------------
# Database-connected helpers (apply, rollback, load state)
# ---------------------------------------------------------------------------

def load_engine_state(db: Session) -> tuple[list[dict], list[dict], list[dict], list[dict], list[BlockedWindow]]:
    entries = [serialize_entry(e) for e in db.query(TimetableEntry).order_by(TimetableEntry.start_time, TimetableEntry.class_name).all()]
    faculty_rows = db.query(Faculty).order_by(Faculty.name).all()
    room_rows = db.query(Room).order_by(Room.name).all()
    all_avail_rows = db.query(ResourceAvailability).all()

    faculty = []
    for f in faculty_rows:
        try:
            elig = json.loads(f.eligible_subjects_json or "[]")
            if not isinstance(elig, list):
                elig = []
        except Exception:
            elig = []
        faculty.append(
            {
                "name": f.name,
                "department": f.department,
                "eligible_subjects": elig,
                "availability_status": getattr(f, "availability_status", "active") or "active",
            }
        )

    rooms = [
        {
            "name": r.name,
            "room_type": r.room_type,
            "capacity": r.capacity,
            "room_subtype": getattr(r, "room_subtype", None),
            "equipment_status": getattr(r, "equipment_status", "operational") or "operational",
            "availability_status": getattr(r, "availability_status", "active") or "active",
        }
        for r in room_rows
    ]

    availability = [
        {
            "id": a.id,
            "resource_type": a.resource_type,
            "resource_name": a.resource_name,
            "start_time": a.start_time,
            "end_time": a.end_time,
            "entry_type": getattr(a, "entry_type", "free") or "free",
            "note": a.note,
        }
        for a in all_avail_rows
        if (getattr(a, "entry_type", "free") or "free") == "free"
    ]

    # Determine full-day bounds dynamically for status-based blocks (leave / room outage)
    slots = derive_candidate_slots(entries, availability)
    day_start = slots[0][0] if slots else "10:00"
    day_end = slots[-1][1] if slots else "13:00"

    active_disruptions = db.query(Disruption).filter(Disruption.status == "applied").all()
    blocked_windows = [
        BlockedWindow(
            resource_type=_normalize_resource_type(d.resource_type),
            resource_name=d.resource_name,
            start_time=d.start_time,
            end_time=d.end_time,
            source_code=d.code,
            reason=d.summary or d.raw_message,
        )
        for d in active_disruptions
    ]

    # Include explicit slot-level unavailable windows from Availability Management
    for a in all_avail_rows:
        if (getattr(a, "entry_type", "free") or "free") == "unavailable":
            blocked_windows.append(
                BlockedWindow(
                    resource_type=_normalize_resource_type(a.resource_type),
                    resource_name=a.resource_name,
                    start_time=a.start_time,
                    end_time=a.end_time,
                    source_code="ADMIN",
                    reason=a.note or "Marked unavailable by coordinator",
                )
            )

    # Include faculty marked on_leave or unavailable
    for f in faculty_rows:
        st = getattr(f, "availability_status", "active") or "active"
        if st != "active":
            blocked_windows.append(
                BlockedWindow(
                    resource_type="faculty",
                    resource_name=f.name,
                    start_time=day_start,
                    end_time=day_end,
                    source_code="ADMIN",
                    reason=f.status_note or f"Faculty marked {st.replace('_', ' ')}",
                )
            )

    # Include classrooms/labs marked unavailable/maintenance or labs with equipment outage
    for r in room_rows:
        st = getattr(r, "availability_status", "active") or "active"
        eq = getattr(r, "equipment_status", "operational") or "operational"
        if st != "active" or eq == "outage":
            reason = r.status_note or (
                f"Laboratory equipment outage ({r.equipment_notes or 'systems down'})"
                if eq == "outage"
                else f"Marked {st.replace('_', ' ')}"
            )
            blocked_windows.append(
                BlockedWindow(
                    resource_type=r.room_type,
                    resource_name=r.name,
                    start_time=day_start,
                    end_time=day_end,
                    source_code="ADMIN",
                    reason=reason,
                )
            )

    return entries, faculty, rooms, availability, blocked_windows


def get_current_version(db: Session) -> ScheduleVersion:
    ver = db.query(ScheduleVersion).filter(ScheduleVersion.is_current == True).first()  # noqa: E712
    if not ver:
        ver = db.query(ScheduleVersion).order_by(ScheduleVersion.version_number.desc()).first()
    return ver


def apply_timetable_changes(
    db: Session,
    disruption: ResolvedDisruption,
    alternative: ResolutionAlternative,
    notifications_payload: list[dict],
) -> tuple[Disruption, ScheduleVersion, list[ValidationCheck], list[StudentNotification]]:
    """
    Re-validates the chosen alternative against the latest committed timetable
    and atomically persists Disruption, TimetableEntry updates, ScheduleVersion,
    ScheduleChange audit rows, and StudentNotification records.
    """
    entries, _faculty, rooms, availability, active_blocked = load_engine_state(db)
    original_map = {e["entry_code"]: e for e in entries}
    rooms_map = {r["name"].strip().lower(): r for r in rooms}

    new_bw = BlockedWindow(
        resource_type=_normalize_resource_type(disruption.resource_type),
        resource_name=disruption.resource_name,
        start_time=disruption.start_time,
        end_time=disruption.end_time,
        source_code="NEW",
        reason=disruption.interpreted_summary,
    )

    # Rebuild proposed schedule directly from current DB + explicit change proposals (never blindly trust client payload)
    proposed_map = {e["entry_code"]: copy.deepcopy(e) for e in entries}
    for ch in alternative.changes:
        if ch.entry_code not in proposed_map:
            raise ValueError(f"Unknown timetable entry code: {ch.entry_code}")
        target = proposed_map[ch.entry_code]
        target["faculty_name"] = ch.after_faculty
        target["room_name"] = ch.after_room
        r_info = rooms_map.get(ch.after_room.strip().lower())
        if not r_info:
            raise ValueError(f"Unknown room or laboratory: {ch.after_room}")
        target["room_type"] = r_info["room_type"]
        target["start_time"] = ch.after_start_time
        target["end_time"] = ch.after_end_time
        target["status"] = "rescheduled"

    proposed_list = list(proposed_map.values())
    passed, checks = validate_full_schedule(
        proposed_list, original_map, rooms_map, availability, active_blocked + [new_bw]
    )
    if not passed:
        failed_details = "; ".join(f"{c.check_name}: {c.detail}" for c in checks if not c.passed)
        raise ValueError(f"Independent validation rejected this change: {failed_details}")

    # Create Disruption record
    count = db.query(Disruption).count()
    code = f"INC-{count + 1:03d}"
    affected_summary = [
        {
            "entry_code": ch.entry_code,
            "class_name": ch.class_name,
            "subject": ch.subject,
            "before_slot": ch.before_slot_label,
            "before_faculty": ch.before_faculty,
            "before_room": ch.before_room,
        }
        for ch in alternative.changes
    ]
    dis_record = Disruption(
        code=code,
        raw_message=disruption.raw_message,
        resource_type=disruption.resource_type,
        resource_name=disruption.resource_name,
        disruption_type=disruption.disruption_type,
        start_time=disruption.start_time,
        end_time=disruption.end_time,
        scope=disruption.scope,
        status="applied",
        summary=disruption.interpreted_summary,
        validation_outcome="passed",
        affected_classes_json=json.dumps(affected_summary),
        selected_plan_json=json.dumps(alternative.model_dump(exclude={"proposed_timetable"})),
    )
    db.add(dis_record)
    db.flush()

    # Apply changes to TimetableEntry rows
    entry_rows = {
        e.entry_code: e for e in db.query(TimetableEntry).all()
    }
    change_records: list[ScheduleChange] = []
    for ch in alternative.changes:
        row = entry_rows[ch.entry_code]
        before_dict = {
            "faculty_name": row.faculty_name,
            "room_name": row.room_name,
            "start_time": row.start_time,
            "end_time": row.end_time,
            "slot_label": format_slot_label(row.start_time, row.end_time),
        }
        row.faculty_name = ch.after_faculty
        row.room_name = ch.after_room
        row.room_type = rooms_map[ch.after_room.strip().lower()]["room_type"]
        row.start_time = ch.after_start_time
        row.end_time = ch.after_end_time
        row.status = "rescheduled"
        row.modification_reason = ch.reason
        row.last_disruption_id = dis_record.id
        after_dict = {
            "faculty_name": row.faculty_name,
            "room_name": row.room_name,
            "start_time": row.start_time,
            "end_time": row.end_time,
            "slot_label": format_slot_label(row.start_time, row.end_time),
        }
        change_records.append(
            ScheduleChange(
                disruption_id=dis_record.id,
                version_id=0,  # set after version row created
                entry_code=ch.entry_code,
                class_name=ch.class_name,
                subject=ch.subject,
                before_json=json.dumps(before_dict),
                after_json=json.dumps(after_dict),
                reason=ch.reason,
                validation_passed=True,
            )
        )

    db.flush()

    # Snapshot new version
    latest_ver = db.query(ScheduleVersion).order_by(ScheduleVersion.version_number.desc()).first()
    next_ver_num = (latest_ver.version_number + 1) if latest_ver else 1
    db.query(ScheduleVersion).update({"is_current": False})

    all_entries_now = [serialize_entry(e) for e in db.query(TimetableEntry).order_by(TimetableEntry.start_time, TimetableEntry.class_name).all()]
    active_ids = [d.id for d in db.query(Disruption).filter(Disruption.status == "applied").all()]

    version = ScheduleVersion(
        version_number=next_ver_num,
        label=f"{code}: {disruption.resource_name} unavailable",
        description=disruption.interpreted_summary,
        disruption_id=dis_record.id,
        snapshot_json=json.dumps(all_entries_now),
        active_disruption_ids_json=json.dumps(active_ids),
        is_current=True,
    )
    db.add(version)
    db.flush()

    for cr in change_records:
        cr.version_id = version.id
        db.add(cr)

    saved_notices: list[StudentNotification] = []
    for n in notifications_payload:
        notice = StudentNotification(
            disruption_id=dis_record.id,
            class_name=n["class_name"],
            subject=n["subject"],
            time_slot=n["time_slot"],
            message=n["message"],
            source=n.get("source", "gemini"),
        )
        db.add(notice)
        saved_notices.append(notice)

    db.commit()
    db.refresh(dis_record)
    db.refresh(version)
    for n in saved_notices:
        db.refresh(n)

    return dis_record, version, checks, saved_notices


def rollback_timetable_changes(
    db: Session, target_version_number: Optional[int] = None
) -> ScheduleVersion:
    """
    Restore the timetable to the previous version (undo) or a specific historical version.
    Reverts active disruption statuses that are not part of the target version.
    """
    current = get_current_version(db)
    if target_version_number is None:
        target = (
            db.query(ScheduleVersion)
            .filter(ScheduleVersion.version_number < current.version_number)
            .order_by(ScheduleVersion.version_number.desc())
            .first()
        )
        if not target:
            raise ValueError("Already at the initial baseline schedule. Nothing to undo.")
    else:
        target = (
            db.query(ScheduleVersion)
            .filter(ScheduleVersion.version_number == target_version_number)
            .first()
        )
        if not target:
            raise ValueError(f"Schedule version v{target_version_number} does not exist.")

    snapshot = json.loads(target.snapshot_json)
    active_ids = set(json.loads(target.active_disruption_ids_json or "[]"))

    entry_rows = {e.entry_code: e for e in db.query(TimetableEntry).all()}
    for item in snapshot:
        row = entry_rows.get(item["entry_code"])
        if not row:
            continue
        row.faculty_name = item["faculty_name"]
        row.room_name = item["room_name"]
        row.room_type = item["room_type"]
        row.start_time = item["start_time"]
        row.end_time = item["end_time"]
        row.status = item["status"]
        row.modification_reason = item.get("modification_reason")
        row.last_disruption_id = item.get("last_disruption_id")

    # Update disruption statuses to match snapshot state
    for dis in db.query(Disruption).all():
        if dis.status == "unresolved":
            continue
        if dis.id in active_ids:
            dis.status = "applied"
        else:
            dis.status = "reverted"

    db.query(ScheduleVersion).update({"is_current": False})
    target.is_current = True
    db.commit()
    db.refresh(target)
    return target
