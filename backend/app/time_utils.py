from __future__ import annotations

import re

DAY_START_MINUTES = 10 * 60  # 10:00
DAY_END_MINUTES = 13 * 60    # 13:00


def parse_time_to_minutes(value: str) -> int:
    """Parse HH:MM (or H / H:MM) string into minutes since midnight."""
    cleaned = value.strip()
    match = re.fullmatch(r"(\d{1,2})(?::(\d{2}))?", cleaned)
    if not match:
        raise ValueError(f"Invalid time format: {value!r}")
    hour = int(match.group(1))
    minute = int(match.group(2) or "0")
    if not (0 <= hour <= 24 and 0 <= minute < 60):
        raise ValueError(f"Time out of range: {value!r}")
    if hour == 24 and minute > 0:
        raise ValueError(f"Time out of range: {value!r}")
    return hour * 60 + minute


def minutes_to_hhmm(minutes: int) -> str:
    h, m = divmod(minutes, 60)
    return f"{h:02d}:{m:02d}"


def normalize_time_str(value: str) -> str:
    return minutes_to_hhmm(parse_time_to_minutes(value))


def intervals_overlap(start_a: str, end_a: str, start_b: str, end_b: str) -> bool:
    """Half-open interval overlap check: [start_a, end_a) intersects [start_b, end_b)."""
    a1 = parse_time_to_minutes(start_a)
    a2 = parse_time_to_minutes(end_a)
    b1 = parse_time_to_minutes(start_b)
    b2 = parse_time_to_minutes(end_b)
    return a1 < b2 and b1 < a2


def interval_contains(
    container_start: str, container_end: str, target_start: str, target_end: str
) -> bool:
    """Return True if [target_start, target_end) is completely inside [container_start, container_end)."""
    c1 = parse_time_to_minutes(container_start)
    c2 = parse_time_to_minutes(container_end)
    t1 = parse_time_to_minutes(target_start)
    t2 = parse_time_to_minutes(target_end)
    return c1 <= t1 and t2 <= c2


def format_hour_12(value: str) -> str:
    """Format 11:00 -> '11 AM', 13:00 -> '1 PM', 12:30 -> '12:30 PM'."""
    total = parse_time_to_minutes(value)
    h, m = divmod(total, 60)
    suffix = "AM" if h < 12 else "PM"
    display_h = h % 12 or 12
    if m == 0:
        return f"{display_h} {suffix}"
    return f"{display_h}:{m:02d} {suffix}"


def format_slot_label(start_time: str, end_time: str) -> str:
    """Format 11:00, 12:00 -> '11 AM–12 PM'."""
    return f"{format_hour_12(start_time)}–{format_hour_12(end_time)}"


def format_slot_compact(start_time: str, end_time: str) -> str:
    """Format 11:00, 12:00 -> '11–12'."""
    s_h, s_m = divmod(parse_time_to_minutes(start_time), 60)
    e_h, e_m = divmod(parse_time_to_minutes(end_time), 60)
    s_disp = s_h % 12 or 12
    e_disp = e_h % 12 or 12
    s_part = f"{s_disp}:{s_m:02d}" if s_m else f"{s_disp}"
    e_part = f"{e_disp}:{e_m:02d}" if e_m else f"{e_disp}"
    return f"{s_part}–{e_part}"


def merge_intervals(intervals: list[tuple[int, int]]) -> list[tuple[int, int]]:
    if not intervals:
        return []
    ordered = sorted(intervals)
    merged: list[tuple[int, int]] = [ordered[0]]
    for start, end in ordered[1:]:
        prev_start, prev_end = merged[-1]
        if start <= prev_end:
            merged[-1] = (prev_start, max(prev_end, end))
        else:
            merged.append((start, end))
    return merged


def subtract_intervals(
    base: list[tuple[int, int]], busy: list[tuple[int, int]]
) -> list[tuple[int, int]]:
    """Subtract busy half-open intervals from base intervals."""
    result = merge_intervals(base)
    for b_start, b_end in merge_intervals(busy):
        next_result: list[tuple[int, int]] = []
        for s, e in result:
            if b_end <= s or b_start >= e:
                next_result.append((s, e))
            else:
                if s < b_start:
                    next_result.append((s, b_start))
                if b_end < e:
                    next_result.append((b_end, e))
        result = next_result
    return result
