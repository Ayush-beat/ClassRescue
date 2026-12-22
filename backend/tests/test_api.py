import os
import sys
from pathlib import Path

BACKEND_DIR = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(BACKEND_DIR))

TEST_DB = BACKEND_DIR / "test_api_temp.db"
if TEST_DB.exists():
    TEST_DB.unlink()

os.environ["DATABASE_URL"] = f"sqlite:///{TEST_DB.as_posix()}"
os.environ["GEMINI_API_KEY"] = ""

from fastapi.testclient import TestClient
from app.main import app


def test_full_api_workflow():
    with TestClient(app) as client:
        # Health & initial baseline
        h = client.get("/api/health")
        assert h.status_code == 200
        assert h.json()["timetable_entries"] == 4
        assert h.json()["current_version"] == 1
        assert h.json()["gemini_configured"] is False

        # Stats
        s = client.get("/api/dashboard/stats")
        assert s.status_code == 200
        assert s.json()["total_lectures"] == 4
        assert s.json()["rescheduled_lectures"] == 0

        # Timetable filtering
        tt = client.get("/api/timetable/current")
        assert tt.status_code == 200
        assert len(tt.json()) == 4

        tt_sya = client.get("/api/timetable/current?class_name=SY-A")
        assert len(tt_sya.json()) == 2

        # Resources
        res = client.get("/api/resources/availability")
        assert res.status_code == 200
        assert len(res.json()["faculty"]) == 4
        assert len(res.json()["labs"]) == 2

        # Missing GEMINI_API_KEY must return explicit 503 (never fake AI response!)
        ana = client.post("/api/disruptions/analyse", json={"message": "Patil sir is on leave after 11."})
        assert ana.status_code == 503
        assert "GEMINI_API_KEY" in ana.json()["detail"]

        # Simulate structured disruption 1 (Patil leave after 11)
        d1 = {
            "raw_message": "Patil sir is on leave after 11.",
            "resource_type": "teacher",
            "resource_name": "Patil",
            "disruption_type": "unavailable",
            "start_time": "11:00",
            "end_time": "13:00",
            "scope": "period",
            "interpreted_summary": "Patil unavailable 11:00–13:00",
        }
        sim1 = client.post("/api/disruptions/simulate", json={"disruption": d1})
        assert sim1.status_code == 200
        body1 = sim1.json()
        assert body1["status"] == "resolved"
        assert body1["alternatives"][0]["changes"][0]["after_faculty"] == "Deshmukh"

        # Apply disruption 1
        app1 = client.post(
            "/api/disruptions/apply",
            json={
                "disruption": d1,
                "alternative": body1["alternatives"][0],
                "generate_ai_notice": False,
            },
        )
        assert app1.status_code == 200
        assert app1.json()["version_number"] == 2
        assert len(app1.json()["notifications"]) == 1
        assert "SY-B" in app1.json()["notifications"][0]["message"]
        assert "Deshmukh" in app1.json()["notifications"][0]["message"]

        # Simulate & apply disruption 2 (Lab 2 down today) on top of v2
        d2 = {
            "raw_message": "Lab 2 PCs are down today.",
            "resource_type": "lab",
            "resource_name": "Lab 2",
            "disruption_type": "unavailable",
            "start_time": "10:00",
            "end_time": "13:00",
            "scope": "today",
            "interpreted_summary": "Lab 2 unavailable today",
        }
        sim2 = client.post("/api/disruptions/simulate", json={"disruption": d2})
        assert sim2.status_code == 200
        body2 = sim2.json()
        assert body2["status"] == "resolved"
        assert body2["alternatives"][0]["changes"][0]["after_room"] == "Lab 1"
        assert body2["alternatives"][0]["changes"][0]["after_start_time"] == "12:00"

        app2 = client.post(
            "/api/disruptions/apply",
            json={
                "disruption": d2,
                "alternative": body2["alternatives"][0],
                "generate_ai_notice": False,
            },
        )
        assert app2.status_code == 200
        assert app2.json()["version_number"] == 3

        # Confirm both modifications persisted
        tt_now = {e["entry_code"]: e for e in client.get("/api/timetable/current").json()}
        assert tt_now["TT-003"]["faculty_name"] == "Deshmukh"
        assert tt_now["TT-002"]["room_name"] == "Lab 1"
        assert tt_now["TT-002"]["start_time"] == "12:00"

        # History & Versions
        hist = client.get("/api/disruptions/history")
        assert len(hist.json()) == 2
        vers = client.get("/api/timetable/history")
        assert len(vers.json()) == 3

        # Manual conflict validation endpoint (Test 8)
        bad = client.post(
            "/api/timetable/validate-assignment",
            json={
                "entry_code": "TT-003",
                "faculty_name": "Joshi",
                "room_name": "302",
                "start_time": "12:00",
                "end_time": "13:00",
            },
        )
        assert bad.status_code == 200
        assert bad.json()["valid"] is False

        # Undo last change (should restore v2 preserving Patil fix!)
        undo = client.post("/api/timetable/undo")
        assert undo.status_code == 200
        assert undo.json()["version_number"] == 2
        tt_after_undo = {e["entry_code"]: e for e in undo.json()["timetable"]}
        assert tt_after_undo["TT-003"]["faculty_name"] == "Deshmukh"
        assert tt_after_undo["TT-002"]["room_name"] == "Lab 2"

        # Restore v1
        rest = client.post("/api/timetable/restore", json={"version_number": 1})
        assert rest.status_code == 200
        assert rest.json()["version_number"] == 1

        # Reset baseline
        rst = client.post("/api/system/reset")
        assert rst.status_code == 200

    if TEST_DB.exists():
        TEST_DB.unlink()
