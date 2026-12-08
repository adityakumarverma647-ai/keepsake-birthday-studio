import io
import os
import sys
from pathlib import Path

import pytest
from fastapi.testclient import TestClient
from PIL import Image

# Isolate test DB and storage into a temporary directory before importing app
TEST_ROOT = Path(__file__).resolve().parent / ".tmp_test_data"
os.environ["DATABASE_PATH"] = str(TEST_ROOT / "test_birthday.db")
os.environ["STORAGE_ROOT"] = str(TEST_ROOT / "storage")
os.environ["APP_SECRET_KEY"] = "test-secret-key-for-pytest-only-1234567890"
os.environ.pop("STUDIO_ADMIN_EMAIL", None)
os.environ.pop("STUDIO_ADMIN_PASSWORD", None)

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

import shutil
from app.main import app


def _make_png_bytes(width=120, height=90, color=(236, 35, 128)) -> bytes:
    buf = io.BytesIO()
    img = Image.new("RGB", (width, height), color=color)
    img.save(buf, format="PNG")
    return buf.getvalue()


@pytest.fixture(scope="module")
def client():
    if TEST_ROOT.exists():
        shutil.rmtree(TEST_ROOT)
    TEST_ROOT.mkdir(parents=True, exist_ok=True)
    with TestClient(app) as c:
        yield c
    if TEST_ROOT.exists():
        shutil.rmtree(TEST_ROOT, ignore_errors=True)


def test_01_studio_setup_and_auth_enforcement(client: TestClient):
    # Unauthenticated access must fail
    r = client.get("/api/projects")
    assert r.status_code == 401

    status_res = client.get("/api/auth/status")
    assert status_res.status_code == 200
    assert status_res.json()["needs_setup"] is True

    setup_res = client.post(
        "/api/auth/setup",
        json={"email": "creator@example.com", "display_name": "Aditya", "password": "strongpassword123"},
    )
    assert setup_res.status_code == 200
    assert setup_res.json()["user"]["email"] == "creator@example.com"

    # Second setup attempt must be rejected
    dup_setup = client.post(
        "/api/auth/setup",
        json={"email": "other@example.com", "display_name": "Other", "password": "strongpassword123"},
    )
    assert dup_setup.status_code == 400


def test_02_multi_project_creation_and_configuration(client: TestClient):
    # Project A: Best friend Aanya
    p1 = client.post(
        "/api/projects",
        json={
            "recipient_name": "Aanya",
            "recipient_nickname": "Aanu",
            "creator_name": "Aditya",
            "relationship_category": "friends",
            "relationship_label": "Female friend",
            "birthday_date": "28 September",
            "age": 24,
            "slug": "friend-aanya",
        },
    )
    assert p1.status_code == 201
    proj_a = p1.json()["project"]
    assert proj_a["slug"] == "friend-aanya"
    assert len(proj_a["cakes_config"]["cakes"]) >= 8

    # Project B: Sister Rhea
    p2 = client.post(
        "/api/projects",
        json={
            "recipient_name": "Rhea",
            "creator_name": "Aditya",
            "relationship_category": "family",
            "relationship_label": "Sister",
            "slug": "sister-rhea",
        },
    )
    assert p2.status_code == 201
    proj_b = p2.json()["project"]
    assert proj_b["id"] != proj_a["id"]
    assert proj_b["slug"] == "sister-rhea"

    # Configure Project A password (PIN)
    pw_res = client.put(
        f"/api/projects/{proj_a['id']}/password",
        json={"password_mode": "pin", "password_value": "2809", "password_hint": "Your birthday DDMM"},
    )
    assert pw_res.status_code == 200
    assert pw_res.json()["project"]["has_password"] is True
    assert "password_hash" not in pw_res.json()["project"]

    # Upload 12 photos to Project A (verifying no 5-photo limit and aspect ratio metadata)
    files = [("files", (f"mem_{i}.png", _make_png_bytes(160, 100), "image/png")) for i in range(12)]
    up_res = client.post(f"/api/projects/{proj_a['id']}/photos", files=files)
    assert up_res.status_code == 200
    uploaded_photos = up_res.json()["photos"]
    assert len(uploaded_photos) == 12
    assert uploaded_photos[0]["width"] == 160
    assert uploaded_photos[0]["height"] == 100

    # Update balloons, surprise, and letter for Project A
    client.put(
        f"/api/projects/{proj_a['id']}/balloons",
        json={
            "balloons": [
                {"color": "#EC2380", "emoji": "🎈", "message": "Best late-night chai partner!"},
                {"color": "#F59E0B", "emoji": "✨", "message": "Always celebrating every win!"},
            ]
        },
    )
    client.put(
        f"/api/projects/{proj_a['id']}/surprise",
        json={
            "style": "mystery-machine",
            "title": "Spin for Your Gift!",
            "subtitle": "3 matching icons unlock your voucher",
            "reveal_heading": "Coffee & Cheesecake Date!",
            "reveal_message": "Redeemable anytime this month!",
            "slot_symbols": ["🎂", "🎁", "✨"],
        },
    )
    client.put(
        f"/api/projects/{proj_a['id']}/letter",
        json={
            "heading": "For Aanya",
            "opening_line": "Dear Aanu,",
            "body": "Thank you for making every ordinary day feel special.",
            "closing_line": "Always cheering for you,",
            "signature": "Aditya",
            "typing_speed": "fast",
        },
    )

    # Upload fake MP3 audio track
    aud = client.post(
        f"/api/projects/{proj_a['id']}/music",
        files={"file": ("birthday.mp3", b"ID3dummy-mp3-bytes", "audio/mpeg")},
        data={"title": "Happy Song", "section_key": "global", "volume": "0.7"},
    )
    assert aud.status_code == 200

    # Publish Project A
    pub_res = client.post(f"/api/projects/{proj_a['id']}/publish")
    assert pub_res.status_code == 200
    assert pub_res.json()["share_path"] == "/birthday/friend-aanya"
    assert pub_res.json()["version"] == 1

    # Verify Project B remained completely untouched
    b_check = client.get(f"/api/projects/{proj_b['id']}").json()["project"]
    assert b_check["status"] == "draft"
    assert len(b_check["photos"]) == 0
    assert b_check["letter"]["body"] == ""


def test_03_guest_security_gate_and_protected_media(client: TestClient):
    # Use a fresh anonymous guest client (no studio session cookie!)
    guest = TestClient(app)

    gate = guest.get("/api/public/projects/friend-aanya/gate")
    assert gate.status_code == 200
    gate_json = gate.json()
    assert gate_json["requires_password"] is True
    assert gate_json["unlocked"] is False
    # Must NEVER expose private content in gate response
    assert "letter" not in gate_json
    assert "photos" not in gate_json
    assert "wishes" not in gate_json

    # Trying to read experience before unlocking must fail with 403
    locked_exp = guest.get("/api/public/projects/friend-aanya/experience")
    assert locked_exp.status_code == 403

    # Wrong PIN must fail with 403
    wrong = guest.post("/api/public/projects/friend-aanya/unlock", json={"code": "9999"})
    assert wrong.status_code == 403

    # Correct PIN unlocks and sets cookie
    right = guest.post("/api/public/projects/friend-aanya/unlock", json={"code": "2809"})
    assert right.status_code == 200
    assert right.json()["unlocked"] is True

    exp_res = guest.get("/api/public/projects/friend-aanya/experience")
    assert exp_res.status_code == 200
    exp = exp_res.json()["experience"]
    assert exp["recipient_name"] == "Aanya"
    assert len(exp["photos"]) == 12
    assert exp["letter"]["body"] == "Thank you for making every ordinary day feel special."

    # Private media is accessible after unlock, and blocked for an unauthenticated third client
    photo_url = exp["photos"][0]["public_url"]
    assert guest.get(photo_url).status_code == 200

    anon = TestClient(app)
    assert anon.get(photo_url).status_code == 403


def test_04_duplicate_and_delete_isolation(client: TestClient):
    projects = client.get("/api/projects").json()["projects"]
    aanya = next(p for p in projects if p["slug"] == "friend-aanya")

    dup_res = client.post(f"/api/projects/{aanya['id']}/duplicate")
    assert dup_res.status_code == 201
    dup_proj = dup_res.json()["project"]
    assert dup_proj["id"] != aanya["id"]
    assert dup_proj["slug"] != aanya["slug"]
    assert dup_proj["status"] == "draft"
    assert len(dup_proj["photos"]) == 12
    # Media URLs must belong to the duplicated project's own directory
    assert f"/media/{dup_proj['id']}/" in dup_proj["photos"][0]["public_url"]

    # Delete the duplicate and verify original Aanya project & its media remain intact
    del_res = client.delete(f"/api/projects/{dup_proj['id']}")
    assert del_res.status_code == 200

    orig = client.get(f"/api/projects/{aanya['id']}").json()["project"]
    assert len(orig["photos"]) == 12
    assert client.get(orig["photos"][0]["public_url"]).status_code == 200


def test_05_spa_routes_serve_html(client: TestClient):
    for route_path in ["/", "/studio", "/birthday/friend-aanya", "/preview/some-id"]:
        res = client.get(route_path)
        assert res.status_code == 200
        assert "text/html" in res.headers["content-type"]
        assert "Keepsake Studio" in res.text


def test_06_music_and_sfx_system(client: TestClient):
    projects = client.get("/api/projects").json()["projects"]
    aanya = next(p for p in projects if p["slug"] == "friend-aanya")
    rhea = next(p for p in projects if p["slug"] == "sister-rhea")

    # Project A already has 1 track ("Happy Song") -> should be marked is_primary=True automatically
    a_full = client.get(f"/api/projects/{aanya['id']}").json()["project"]
    assert len(a_full["music_tracks"]) == 1
    assert a_full["music_tracks"][0]["is_primary"] is True
    assert a_full["music_tracks"][0]["loop_enabled"] is True

    # Upload a second track to Project A with loop_enabled=False and set it as primary
    t2_res = client.post(
        f"/api/projects/{aanya['id']}/music",
        files={"file": ("celebration.wav", b"RIFF0000WAVEfmt ", "audio/wav")},
        data={"title": "Celebration", "volume": "0.40", "loop_enabled": "false", "is_primary": "true"},
    )
    assert t2_res.status_code == 200
    t2 = t2_res.json()["track"]
    assert t2["is_primary"] is True
    assert t2["loop_enabled"] is False
    assert abs(t2["volume"] - 0.40) < 0.01

    # Replace the audio file on track 2 and verify old URL changes cleanly
    old_url = t2["public_url"]
    rep_res = client.post(
        f"/api/projects/{aanya['id']}/music/{t2['id']}/replace",
        files={"file": ("celebration_v2.ogg", b"OggSdummy-ogg-bytes", "audio/ogg")},
    )
    assert rep_res.status_code == 200
    assert rep_res.json()["track"]["public_url"] != old_url
    assert rep_res.json()["track"]["title"] == "Celebration"

    # Upload a totally independent track to Project B ("Friendship_Song.mp3", volume=0.30, loop=True)
    b_res = client.post(
        f"/api/projects/{rhea['id']}/music",
        files={"file": ("Friendship_Song.mp3", b"ID3rhea-song", "audio/mpeg")},
        data={"title": "Friendship Song", "volume": "0.30", "loop_enabled": "true"},
    )
    assert b_res.status_code == 200
    assert b_res.json()["track"]["is_primary"] is True
    assert abs(b_res.json()["track"]["volume"] - 0.30) < 0.01

    # Upload custom SFX for balloon_pop on Project A
    sfx_res = client.post(
        f"/api/projects/{aanya['id']}/sfx/balloon_pop",
        files={"file": ("pop.wav", b"RIFF0000WAVEfmt ", "audio/wav")},
        data={"volume": "0.8"},
    )
    assert sfx_res.status_code == 200
    assert len(sfx_res.json()["project"]["sfx_tracks"]) == 1
    assert sfx_res.json()["project"]["sfx_tracks"][0]["event_key"] == "balloon_pop"

    # Republish Project A and verify guest experience receives updated primary music + SFX
    pub = client.post(f"/api/projects/{aanya['id']}/publish")
    assert pub.status_code == 200
    assert pub.json()["version"] == 2

    guest = TestClient(app)
    assert guest.post("/api/public/projects/friend-aanya/unlock", json={"code": "2809"}).status_code == 200
    exp = guest.get("/api/public/projects/friend-aanya/experience").json()["experience"]
    primary = next(t for t in exp["music_tracks"] if t["is_primary"])
    assert primary["title"] == "Celebration"
    assert primary["loop_enabled"] is False
    assert exp["sfx_tracks"][0]["event_key"] == "balloon_pop"
    assert guest.get(primary["public_url"]).status_code == 200
    assert guest.get(exp["sfx_tracks"][0]["public_url"]).status_code == 200

    # Unauthenticated client must still be blocked from Project A music & SFX media
    anon = TestClient(app)
    assert anon.get(primary["public_url"]).status_code == 403
    assert anon.get(exp["sfx_tracks"][0]["public_url"]).status_code == 403

    # Project B remains draft and unaffected
    b_check = client.get(f"/api/projects/{rhea['id']}").json()["project"]
    assert b_check["status"] == "draft"
    assert len(b_check["music_tracks"]) == 1
    assert b_check["music_tracks"][0]["title"] == "Friendship Song"
    assert len(b_check["sfx_tracks"]) == 0


def test_07_advanced_design_song_slide_and_focal_point(client: TestClient):
    projects = client.get("/api/projects").json()["projects"]
    aanya = next(p for p in projects if p["slug"] == "friend-aanya")
    rhea = next(p for p in projects if p["slug"] == "sister-rhea")

    # 1. Update theme_config, animation_config, and intro_config with new presentation options
    settings_res = client.put(
        f"/api/projects/{aanya['id']}/settings",
        json={
            "theme_config": {
                "content_bg_style": "glass",
                "panel_color": "lavender",
                "panel_opacity": 0.78,
                "decoration_style": "full-party",
                "balloon_size": "xl",
                "balloon_quantity": 5,
                "gallery_layout": "parallelogram-timeline",
                "video_frame_style": "vintage-tv",
            },
            "animation_config": {
                "cake_assembly_enabled": True,
                "heart_scratch_enabled": True,
            },
            "intro_config": {
                "heart_scratch_instruction": "Rub the heart to unwrap your birthday!",
            },
        },
    )
    assert settings_res.status_code == 200
    updated_a = settings_res.json()["project"]
    assert updated_a["settings"]["theme_config"]["content_bg_style"] == "glass"
    assert updated_a["settings"]["theme_config"]["gallery_layout"] == "parallelogram-timeline"
    assert updated_a["settings"]["theme_config"]["video_frame_style"] == "vintage-tv"
    assert updated_a["settings"]["theme_config"]["balloon_size"] == "xl"
    assert updated_a["settings"]["theme_config"]["balloon_quantity"] == 5
    assert updated_a["settings"]["animation_config"]["heart_scratch_enabled"] is True
    assert updated_a["settings"]["animation_config"]["cake_assembly_enabled"] is True
    assert updated_a["settings"]["intro_config"]["heart_scratch_instruction"] == "Rub the heart to unwrap your birthday!"

    # 2. Update photo focal_point
    first_photo = updated_a["photos"][0]
    focal_res = client.patch(
        f"/api/projects/{aanya['id']}/photos/{first_photo['id']}",
        json={"focal_point": "top"},
    )
    assert focal_res.status_code == 200
    assert focal_res.json()["photo"]["focal_point"] == "top"

    # 3. Upload dedicated personalized song slide audio and configure settings
    upload_res = client.post(
        f"/api/projects/{aanya['id']}/song-slide/upload",
        files={"file": ("bestie_song.mp3", b"ID3\x04\x00\x00\x00\x00\x00\x10TAG", "audio/mpeg")},
        data={
            "title": "Our Anthem",
            "artist": "Bestie Mix",
            "description": "Listen for 20 seconds before continuing!",
        },
    )
    assert upload_res.status_code == 200
    song_cfg = upload_res.json()["song_slide_config"]
    assert song_cfg["enabled"] is True
    assert song_cfg["title"] == "Our Anthem"
    assert f"/media/{aanya['id']}/" in song_cfg["public_url"]

    patch_song = client.put(
        f"/api/projects/{aanya['id']}/song-slide",
        json={
            "enabled": True,
            "required": True,
            "min_listen_seconds": 22,
            "volume": 0.9,
        },
    )
    assert patch_song.status_code == 200
    assert patch_song.json()["song_slide_config"]["min_listen_seconds"] == 22
    assert abs(patch_song.json()["song_slide_config"]["volume"] - 0.9) < 0.01

    # 4. Duplicate project and confirm song_slide_config & focal_point are isolated cleanly
    dup_res = client.post(f"/api/projects/{aanya['id']}/duplicate")
    assert dup_res.status_code == 201
    dup_proj = dup_res.json()["project"]
    assert dup_proj["photos"][0]["focal_point"] == "top"
    assert f"/media/{dup_proj['id']}/" in dup_proj["settings"]["song_slide_config"]["public_url"]
    assert f"/media/{aanya['id']}/" not in dup_proj["settings"]["song_slide_config"]["public_url"]

    # Delete song slide audio on the duplicate and ensure original project's audio stays intact
    del_audio_res = client.delete(f"/api/projects/{dup_proj['id']}/song-slide/audio")
    assert del_audio_res.status_code == 200
    assert del_audio_res.json()["project"]["settings"]["song_slide_config"]["public_url"] == ""
    assert client.delete(f"/api/projects/{dup_proj['id']}").status_code == 200

    # 5. Publish Project A and verify guest experience exposes new config + authorized song-slide stream
    pub = client.post(f"/api/projects/{aanya['id']}/publish")
    assert pub.status_code == 200

    guest = TestClient(app)
    assert guest.post("/api/public/projects/friend-aanya/unlock", json={"code": "2809"}).status_code == 200
    exp = guest.get("/api/public/projects/friend-aanya/experience").json()["experience"]
    assert exp["settings"]["theme_config"]["gallery_layout"] == "parallelogram-timeline"
    assert exp["photos"][0]["focal_point"] == "top"
    assert exp["settings"]["song_slide_config"]["enabled"] is True
    assert guest.get(exp["settings"]["song_slide_config"]["public_url"]).status_code == 200

    anon = TestClient(app)
    assert anon.get(exp["settings"]["song_slide_config"]["public_url"]).status_code == 403

    # 6. Confirm Project B remains isolated without Project A's song slide
    rhea_check = client.get(f"/api/projects/{rhea['id']}").json()["project"]
    assert rhea_check["settings"]["song_slide_config"]["public_url"] == ""


def test_08_video_categories_and_reorder(client: TestClient):
    projects = client.get("/api/projects").json()["projects"]
    aanya = next(p for p in projects if p["slug"] == "friend-aanya")

    # Upload one "memories" video and one "wishes" video
    v1 = client.post(
        f"/api/projects/{aanya['id']}/videos",
        files={"file": ("trip.mp4", b"\x00\x00\x00\x18ftypmp42\x00\x00\x00\x00mp42isom", "video/mp4")},
        data={"title": "Goa Trip", "caption": "Best weekend", "category": "memories"},
    )
    assert v1.status_code == 200
    assert v1.json()["video"]["category"] == "memories"

    v2 = client.post(
        f"/api/projects/{aanya['id']}/videos",
        files={"file": ("ai_wish.mp4", b"\x00\x00\x00\x18ftypmp42\x00\x00\x00\x00mp42isom", "video/mp4")},
        data={"title": "Birthday Greetings", "caption": "From everyone!", "category": "wishes"},
    )
    assert v2.status_code == 200
    assert v2.json()["video"]["category"] == "wishes"

    vid1_id = v1.json()["video"]["id"]
    vid2_id = v2.json()["video"]["id"]

    # Reorder videos & edit category
    reord = client.put(
        f"/api/projects/{aanya['id']}/videos/reorder",
        json={"ordered_ids": [vid2_id, vid1_id]},
    )
    assert reord.status_code == 200

    patch_cat = client.patch(
        f"/api/projects/{aanya['id']}/videos/{vid1_id}",
        json={"category": "wishes", "title": "Surprise Wish"},
    )
    assert patch_cat.status_code == 200
    assert patch_cat.json()["video"]["category"] == "wishes"
    assert patch_cat.json()["video"]["title"] == "Surprise Wish"

    # Switch back and publish
    assert client.patch(
        f"/api/projects/{aanya['id']}/videos/{vid1_id}",
        json={"category": "memories", "title": "Goa Trip"},
    ).status_code == 200
    assert client.post(f"/api/projects/{aanya['id']}/publish").status_code == 200

    guest = TestClient(app)
    assert guest.post("/api/public/projects/friend-aanya/unlock", json={"code": "2809"}).status_code == 200
    exp = guest.get("/api/public/projects/friend-aanya/experience").json()["experience"]
    cats = [v["category"] for v in exp["videos"]]
    assert cats == ["wishes", "memories"]


def test_09_cake_cuts_and_editable_slide_texts(client: TestClient):
    projects = client.get("/api/projects").json()["projects"]
    aanya = next(p for p in projects if p["slug"] == "friend-aanya")
    rhea = next(p for p in projects if p["slug"] == "sister-rhea")

    # Configure custom required cake cuts (3) + independent slide copy + {name}/{sender} tokens
    res = client.put(
        f"/api/projects/{aanya['id']}/settings",
        json={
            "animation_config": {
                "cake_assembly_enabled": True,
                "cake_cuts_required": 3,
            },
            "intro_config": {
                "cake_heading": "Birthday Cake Time",
                "cake_cut_instruction": "Drag cleanly side-to-side for {name}",
                "gift_button_text": "Unwrap Your Gift Box 🎁",
                "photo_heading": "Cherished Snapshots by {sender}",
                "video_heading": "Recorded Messages",
            },
        },
    )
    assert res.status_code == 200
    proj = res.json()["project"]
    assert proj["settings"]["animation_config"]["cake_cuts_required"] == 3
    assert proj["settings"]["intro_config"]["gift_button_text"] == "Unwrap Your Gift Box 🎁"
    assert "3D" not in proj["settings"]["intro_config"]["gift_button_text"]

    # Confirm default/clean defaults have no forced name & no "3D" in gift button
    rhea_check = client.get(f"/api/projects/{rhea['id']}").json()["project"]
    assert rhea_check["settings"]["animation_config"]["cake_cuts_required"] == 2
    assert rhea_check["settings"]["intro_config"]["gift_button_text"] == "Unwrap Your Gift Box 🎁"
    assert rhea_check["settings"]["intro_config"]["cake_heading"] == "Choose a Birthday Cake 🎂"

    # Publish Project A & verify guest experience payload receives independent config
    assert client.post(f"/api/projects/{aanya['id']}/publish").status_code == 200
    guest = TestClient(app)
    assert guest.post("/api/public/projects/friend-aanya/unlock", json={"code": "2809"}).status_code == 200
    exp = guest.get("/api/public/projects/friend-aanya/experience").json()["experience"]
    assert exp["settings"]["animation_config"]["cake_cuts_required"] == 3
    assert exp["settings"]["intro_config"]["cake_cut_instruction"] == "Drag cleanly side-to-side for {name}"
    assert exp["settings"]["intro_config"]["gift_button_text"] == "Unwrap Your Gift Box 🎁"


def test_10_manager_signup_role_isolation(client: TestClient):
    # Verify Admin status retains 'admin' role
    admin_status = client.get("/api/auth/status").json()
    assert admin_status["authenticated"] is True
    assert admin_status["user"]["role"] == "admin"

    admin_projects = client.get("/api/projects").json()["projects"]
    aanya_id = next(p["id"] for p in admin_projects if p["slug"] == "friend-aanya")

    # Public signup client cannot register with a role='admin' field
    mgr_client = TestClient(app)
    bad_role = mgr_client.post(
        "/api/auth/signup",
        json={
            "display_name": "Sneaky User",
            "email": "sneaky@example.com",
            "password": "password123",
            "confirm_password": "password123",
            "role": "admin",
        },
    )
    assert bad_role.status_code == 422

    # Mismatched password confirmation rejected
    mismatch = mgr_client.post(
        "/api/auth/signup",
        json={
            "display_name": "Manager One",
            "email": "manager@example.com",
            "password": "password123",
            "confirm_password": "password999",
        },
    )
    assert mismatch.status_code == 400

    # Valid public registration creates a 'manager' account only
    signup = mgr_client.post(
        "/api/auth/signup",
        json={
            "display_name": "Manager One",
            "email": "manager@example.com",
            "password": "managerpass123",
            "confirm_password": "managerpass123",
        },
    )
    assert signup.status_code == 201
    assert signup.json()["user"]["role"] == "manager"

    # Duplicate email rejected
    dup = mgr_client.post(
        "/api/auth/signup",
        json={
            "display_name": "Manager Dup",
            "email": "manager@example.com",
            "password": "managerpass123",
            "confirm_password": "managerpass123",
        },
    )
    assert dup.status_code == 409

    # Manager cannot view or edit Admin's project
    assert mgr_client.get("/api/projects").json()["projects"] == []
    assert mgr_client.get(f"/api/projects/{aanya_id}").status_code == 404

    # Manager creates their own project cleanly
    own = mgr_client.post("/api/projects", json={"recipient_name": "Sam", "slug": "manager-sam"})
    assert own.status_code == 201
    assert len(mgr_client.get("/api/projects").json()["projects"]) == 1

    # Logout and sign back in as Manager
    assert mgr_client.post("/api/auth/logout").status_code == 200
    assert mgr_client.get("/api/projects").status_code == 401
    relogin = mgr_client.post(
        "/api/auth/login",
        json={"email": "manager@example.com", "password": "managerpass123"},
    )
    assert relogin.status_code == 200
    assert relogin.json()["user"]["role"] == "manager"


def test_11_forgot_password_and_admin_recovery_flow(client: TestClient, monkeypatch):
    import re
    import sqlite3
    from app import config as app_config
    from app import email_service
    from app.database import init_db

    # 1. Unconfigured email provider returns 503 listing required env vars
    monkeypatch.setattr(app_config, "SMTP_HOST", "")
    monkeypatch.setattr(app_config, "RESEND_API_KEY", "")
    monkeypatch.setattr(app_config, "EMAIL_FROM", "")

    status_unconf = client.get("/api/auth/status").json()
    assert status_unconf["email_configured"] is False
    assert "SMTP_HOST" in status_unconf["missing_email_vars"]

    anon = TestClient(app)
    no_email_cfg = anon.post("/api/auth/forgot-password", json={"email": "creator@example.com"})
    assert no_email_cfg.status_code == 503

    # 2. Configure SMTP settings and capture outgoing password reset emails
    monkeypatch.setattr(app_config, "SMTP_HOST", "smtp.example.com")
    monkeypatch.setattr(app_config, "SMTP_PORT", 587)
    monkeypatch.setattr(app_config, "SMTP_USER", "noreply@example.com")
    monkeypatch.setattr(app_config, "SMTP_PASSWORD", "test-smtp-pass")
    monkeypatch.setattr(app_config, "EMAIL_FROM", "noreply@example.com")

    sent_emails = []

    def fake_smtp_send(to_email: str, subject: str, text_body: str, html_body: str):
        sent_emails.append({"to": to_email, "subject": subject, "text": text_body, "html": html_body})

    monkeypatch.setattr(email_service, "_send_via_smtp", fake_smtp_send)
    assert client.get("/api/auth/status").json()["email_configured"] is True

    # Unregistered email returns generic 200 without sending email
    unknown = anon.post("/api/auth/forgot-password", json={"email": "unknown@example.com"})
    assert unknown.status_code == 200
    assert len(sent_emails) == 0

    # Admin requests password recovery email
    req_reset = anon.post("/api/auth/forgot-password", json={"email": "creator@example.com"})
    assert req_reset.status_code == 200
    assert len(sent_emails) == 1
    assert sent_emails[0]["to"] == "creator@example.com"

    m = re.search(r"/studio/reset-password\?token=([A-Za-z0-9_\-]+)", sent_emails[0]["text"])
    assert m is not None
    raw_token = m.group(1)

    # Verify reset token endpoint & SPA reset route
    verify_res = anon.get("/api/auth/reset-password/verify", params={"token": raw_token})
    assert verify_res.status_code == 200
    assert verify_res.json()["valid"] is True
    assert anon.get("/studio/reset-password", params={"token": raw_token}).status_code == 200

    # Password confirmation mismatch fails
    mismatch = anon.post(
        "/api/auth/reset-password",
        json={"token": raw_token, "new_password": "newAdminPass!2026", "confirm_password": "wrongConfirm"},
    )
    assert mismatch.status_code == 400

    # Valid reset logs Admin in with preserved 'admin' role & existing projects
    reset_ok = anon.post(
        "/api/auth/reset-password",
        json={"token": raw_token, "new_password": "newAdminPass!2026", "confirm_password": "newAdminPass!2026"},
    )
    assert reset_ok.status_code == 200
    assert reset_ok.json()["user"]["role"] == "admin"
    assert reset_ok.json()["user"]["email"] == "creator@example.com"

    # Admin immediately accesses existing projects without losing any data
    admin_projs = anon.get("/api/projects").json()["projects"]
    slugs = {p["slug"] for p in admin_projs}
    assert {"friend-aanya", "sister-rhea"}.issubset(slugs)

    # Token is single-use and cannot be replayed
    assert anon.get("/api/auth/reset-password/verify", params={"token": raw_token}).json()["valid"] is False
    replay = anon.post(
        "/api/auth/reset-password",
        json={"token": raw_token, "new_password": "anotherPass123", "confirm_password": "anotherPass123"},
    )
    assert replay.status_code == 400

    # Old password fails; new password signs in cleanly
    assert anon.post("/api/auth/logout").status_code == 200
    assert anon.post("/api/auth/login", json={"email": "creator@example.com", "password": "strongpassword123"}).status_code == 401
    new_login = anon.post("/api/auth/login", json={"email": "creator@example.com", "password": "newAdminPass!2026"})
    assert new_login.status_code == 200
    assert new_login.json()["user"]["role"] == "admin"

    # 3. Verify additive migration preserves earliest existing user as 'admin' on legacy DBs
    legacy_db = TEST_ROOT / "legacy_migration_check.db"
    conn = sqlite3.connect(str(legacy_db))
    conn.execute(
        "CREATE TABLE users (id TEXT PRIMARY KEY, email TEXT UNIQUE NOT NULL, display_name TEXT NOT NULL, password_hash TEXT NOT NULL, created_at TEXT NOT NULL)"
    )
    conn.execute(
        "INSERT INTO users (id, email, display_name, password_hash, created_at) VALUES ('u1', 'legacy@example.com', 'Legacy Admin', 'h', '2026-01-01T00:00:00+00:00')"
    )
    conn.commit()
    conn.close()
    old_db_path = app_config.DATABASE_PATH
    try:
        monkeypatch.setattr(app_config, "DATABASE_PATH", legacy_db)
        from app import database as app_db
        monkeypatch.setattr(app_db, "DATABASE_PATH", legacy_db)
        init_db()
        chk = sqlite3.connect(str(legacy_db))
        role_val = chk.execute("SELECT role FROM users WHERE id = 'u1'").fetchone()[0]
        chk.close()
        assert role_val == "admin"
    finally:
        monkeypatch.setattr(app_config, "DATABASE_PATH", old_db_path)





