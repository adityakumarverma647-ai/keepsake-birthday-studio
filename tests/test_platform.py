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
os.environ["STUDIO_ADMIN_EMAIL"] = ""
os.environ["STUDIO_ADMIN_PASSWORD"] = ""
os.environ["DATABASE_URL"] = ""
os.environ["SUPABASE_DB_URL"] = ""
os.environ["SUPABASE_URL"] = ""
os.environ["SUPABASE_PUBLISHABLE_KEY"] = ""
os.environ["SUPABASE_ANON_KEY"] = ""
os.environ["SUPABASE_SECRET_KEY"] = ""
os.environ["SUPABASE_SERVICE_ROLE_KEY"] = ""
os.environ["SUPABASE_AUTH_ENABLED"] = "false"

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
        init_db()
        chk = sqlite3.connect(str(legacy_db))
        role_val = chk.execute("SELECT role FROM users WHERE id = 'u1'").fetchone()[0]
        chk.close()
        assert role_val == "admin"
    finally:
        monkeypatch.setattr(app_config, "DATABASE_PATH", old_db_path)


def test_12_supabase_auth_storage_and_sql_compat(client: TestClient, monkeypatch):
    import uuid
    from fastapi import HTTPException
    from app import config as app_config
    from app import database as app_db
    from app import routes_public
    from app import routes_studio
    from app import storage as app_storage
    from app import supabase_auth

    # 1. Verify SQL translation & JSONB parsing helpers
    sql = "SELECT 'hello?' AS q, id FROM users WHERE email = ? AND role = ?"
    assert app_db._translate_qmarks(sql) == "SELECT 'hello?' AS q, id FROM users WHERE email = %s AND role = %s"
    assert app_db.parse_json_col({"a": 1}, {}) == {"a": 1}
    assert app_db.parse_json_col('{"b":2}', {}) == {"b": 2}

    # Verify schema SQL includes RLS across all 14 tables & private bucket keepsake-media
    schema_text = (Path(__file__).resolve().parent.parent / "supabase" / "schema.sql").read_text(encoding="utf-8")
    for tbl in (
        "public.users",
        "public.password_reset_tokens",
        "public.birthday_projects",
        "public.project_settings",
        "public.birthday_wishes",
        "public.cake_options",
        "public.balloon_messages",
        "public.surprise_content",
        "public.gallery_photos",
        "public.videos",
        "public.letters",
        "public.music_tracks",
        "public.sfx_tracks",
        "public.publication_records",
    ):
        assert f"ALTER TABLE {tbl} ENABLE ROW LEVEL SECURITY" in schema_text
    assert "VALUES ('keepsake-media', 'keepsake-media', false)" in schema_text

    # 2. Enable Supabase Auth + Storage flags with mocked upstream endpoints
    monkeypatch.setattr(app_config, "SUPABASE_URL", "https://demo-project.supabase.co")
    monkeypatch.setattr(app_config, "SUPABASE_PUBLISHABLE_KEY", "sb_publishable_test")
    monkeypatch.setattr(app_config, "SUPABASE_SECRET_KEY", "sb_secret_test")
    monkeypatch.setattr(app_config, "SUPABASE_AUTH_ENABLED", True)
    monkeypatch.setattr(app_config, "SUPABASE_STORAGE_BUCKET", "keepsake-media")

    sb_users = {}
    uploaded_objects = {}
    recovery_sent = []

    def fake_sign_up(email: str, password: str, display_name: str, redirect_to: str = ""):
        if email in sb_users:
            raise HTTPException(status_code=409, detail="An account with this email already exists.")
        uid = str(uuid.uuid4())
        sb_users[email] = {"id": uid, "email": email, "password": password, "user_metadata": {"display_name": display_name}}
        return {"user": sb_users[email], "access_token": f"sb_tok_{uid}"}

    def fake_admin_create(*, email: str, password: str, display_name: str, user_id=None, email_confirm: bool = True):
        uid = user_id or str(uuid.uuid4())
        sb_users[email] = {"id": uid, "email": email, "password": password, "user_metadata": {"display_name": display_name}}
        return sb_users[email]

    def fake_admin_find(email: str):
        return sb_users.get(email.strip().lower())

    def fake_sign_in(email: str, password: str):
        u = sb_users.get(email)
        if not u or u["password"] != password:
            raise HTTPException(status_code=401, detail="Invalid email or password.")
        return {"user": u, "access_token": f"sb_tok_{u['id']}"}

    def fake_send_recovery(email: str, redirect_to: str):
        recovery_sent.append((email, redirect_to))

    def fake_verify_hash(token_hash: str):
        assert token_hash == "valid-sb-token-hash"
        return "sb-recovery-access-tok"

    def fake_update_pw(access_token: str, new_password: str):
        assert access_token == "sb-recovery-access-tok"
        sb_users["creator@example.com"]["password"] = new_password
        return sb_users["creator@example.com"]

    monkeypatch.setattr(routes_studio, "supabase_sign_up", fake_sign_up)
    monkeypatch.setattr(routes_studio, "supabase_admin_create_user", fake_admin_create)
    monkeypatch.setattr(routes_studio, "supabase_admin_find_user_by_email", fake_admin_find)
    monkeypatch.setattr(routes_studio, "supabase_sign_in", fake_sign_in)
    monkeypatch.setattr(routes_studio, "supabase_send_recovery_email", fake_send_recovery)
    monkeypatch.setattr(routes_studio, "supabase_verify_recovery_token_hash", fake_verify_hash)
    monkeypatch.setattr(routes_studio, "supabase_update_password_with_access_token", fake_update_pw)

    monkeypatch.setattr(
        app_storage,
        "_upload_bytes_supabase",
        lambda key, raw, ctype: uploaded_objects.__setitem__(key, (raw, ctype)),
    )
    monkeypatch.setattr(
        app_storage,
        "create_signed_media_url",
        lambda pid, kind, fn, expires_in=3600: f"https://demo-project.supabase.co/storage/v1/object/sign/keepsake-media/birthday-projects/{pid}/{kind}/{fn}?token=signed",
    )
    monkeypatch.setattr(
        routes_public,
        "create_signed_media_url",
        lambda pid, kind, fn, expires_in=3600: f"https://demo-project.supabase.co/storage/v1/object/sign/keepsake-media/birthday-projects/{pid}/{kind}/{fn}?token=signed",
    )

    # 3. Existing migrated Admin (creator@example.com with password from test_11) logs in seamlessly
    #    even though they are not in sb_users yet — legacy bridge provisions auth.users with same UUID!
    sb_client = TestClient(app)
    login_res = sb_client.post(
        "/api/auth/login",
        json={"email": "creator@example.com", "password": "newAdminPass!2026"},
    )
    assert login_res.status_code == 200
    assert login_res.json()["user"]["role"] == "admin"
    assert "creator@example.com" in sb_users

    # Manager signup via Supabase Auth assigns manager role cleanly
    mgr = TestClient(app)
    s_res = mgr.post(
        "/api/auth/signup",
        json={
            "display_name": "Supabase Manager",
            "email": "sbmgr@example.com",
            "password": "mgrPassword123",
            "confirm_password": "mgrPassword123",
        },
    )
    assert s_res.status_code == 201
    assert s_res.json()["user"]["role"] == "manager"
    assert mgr.get("/api/auth/status").json()["supabase_auth_enabled"] is True

    # 4. Supabase Password Recovery + Reset flow preserves Admin role & projects
    anon = TestClient(app)
    fp = anon.post("/api/auth/forgot-password", json={"email": "creator@example.com"})
    assert fp.status_code == 200
    assert recovery_sent[0][0] == "creator@example.com"
    assert recovery_sent[0][1].endswith("/studio/reset-password")

    rst = anon.post(
        "/api/auth/reset-password",
        json={
            "token_hash": "valid-sb-token-hash",
            "new_password": "recoveredSbPass!2026",
            "confirm_password": "recoveredSbPass!2026",
        },
    )
    assert rst.status_code == 200
    assert rst.json()["user"]["role"] == "admin"
    assert any(p["slug"] == "friend-aanya" for p in anon.get("/api/projects").json()["projects"])

    # 5. Supabase Storage photo upload & 307 Signed URL protection on /media/...
    aanya_id = next(p["id"] for p in anon.get("/api/projects").json()["projects"] if p["slug"] == "friend-aanya")
    up = anon.post(
        f"/api/projects/{aanya_id}/photos",
        files=[("files", ("sb_cloud.png", _make_png_bytes(140, 100), "image/png"))],
    )
    assert up.status_code == 200
    photo_url = up.json()["photos"][0]["public_url"]
    assert any(k.startswith(f"birthday-projects/{aanya_id}/photos/") for k in uploaded_objects)
    assert any(k.startswith(f"birthday-projects/{aanya_id}/thumbs/") for k in uploaded_objects)

    # Unauthenticated request blocked; unlocked guest redirected cleanly to signed URL
    unauth = TestClient(app)
    assert unauth.get(photo_url, follow_redirects=False).status_code == 403
    assert unauth.post("/api/public/projects/friend-aanya/unlock", json={"code": "2809"}).status_code == 200
    redir = unauth.get(photo_url, follow_redirects=False)
    assert redir.status_code == 307
    assert "token=signed" in redir.headers["location"]


def test_13_admin_vs_manager_duplication_isolation(client: TestClient):
    from app.database import db_session
    from app.project_service import duplicate_project_record

    # Sign in as existing Manager created in test_10
    mgr_client = TestClient(app)
    mgr_login = mgr_client.post(
        "/api/auth/login",
        json={"email": "manager@example.com", "password": "managerpass123"},
    )
    assert mgr_login.status_code == 200
    mgr_id = mgr_login.json()["user"]["id"]

    # Manager's project ('manager-sam' from test_10) & Admin's project ('friend-aanya')
    mgr_projs = mgr_client.get("/api/projects").json()["projects"]
    sam_id = next(p["id"] for p in mgr_projs if p["slug"] == "manager-sam")
    admin_projs = client.get("/api/projects").json()["projects"]
    aanya_id = next(p["id"] for p in admin_projs if p["slug"] == "friend-aanya")

    # 1. Manager CANNOT duplicate Admin's project (HTTP 404 + service ValueError)
    assert mgr_client.post(f"/api/projects/{aanya_id}/duplicate").status_code == 404
    with db_session() as conn:
        with pytest.raises(ValueError, match="Source project not found"):
            duplicate_project_record(conn, aanya_id, mgr_id)

    # 2. Manager CAN duplicate their own project
    own_dup = mgr_client.post(f"/api/projects/{sam_id}/duplicate")
    assert own_dup.status_code == 201
    assert own_dup.json()["project"]["slug"].startswith("manager-sam-copy")

    # 3. Admin CAN duplicate Manager's project without altering Manager's original ownership
    admin_dup = client.post(f"/api/projects/{sam_id}/duplicate")
    assert admin_dup.status_code == 201
    assert admin_dup.json()["project"]["slug"].startswith("manager-sam-copy")
    assert admin_dup.json()["project"]["recipient_name"] == "Sam (Copy)"

    # Manager still sees only their own 2 projects (does not see Admin's duplicate)
    mgr_slugs = {p["slug"] for p in mgr_client.get("/api/projects").json()["projects"]}
    assert admin_dup.json()["project"]["slug"] not in mgr_slugs


def test_14_supabase_secret_key_header_modes(monkeypatch):
    from app import config as app_config
    from app import storage as app_storage
    from app import supabase_auth

    monkeypatch.setattr(app_config, "SUPABASE_URL", "https://demo-project.supabase.co")
    monkeypatch.setattr(app_config, "SUPABASE_PUBLISHABLE_KEY", "sb_publishable_demo_key")
    monkeypatch.setattr(app_config, "SUPABASE_STORAGE_BUCKET", "keepsake-media")

    # 1. Modern opaque sb_secret_... key: apikey header only (never Authorization Bearer)
    monkeypatch.setattr(app_config, "SUPABASE_SECRET_KEY", "sb_secret_modern_opaque_key")

    st_headers = app_storage._supabase_headers()
    assert st_headers == {"apikey": "sb_secret_modern_opaque_key"}
    assert "Authorization" not in st_headers

    st_upload_headers = app_storage._supabase_headers(content_type="image/png", upsert=True)
    assert st_upload_headers == {
        "apikey": "sb_secret_modern_opaque_key",
        "Content-Type": "image/png",
        "x-upsert": "true",
    }
    assert "Authorization" not in st_upload_headers

    auth_admin_headers = supabase_auth._admin_headers()
    assert auth_admin_headers == {
        "apikey": "sb_secret_modern_opaque_key",
        "Content-Type": "application/json",
    }
    assert "Authorization" not in auth_admin_headers

    # Publishable header remains unchanged
    assert supabase_auth._pub_headers() == {
        "apikey": "sb_publishable_demo_key",
        "Content-Type": "application/json",
    }

    # 2. Legacy service_role JWT (eyJ...): retain both apikey and Authorization Bearer
    legacy_jwt = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJyb2xlIjoic2VydmljZV9yb2xlIn0.sig"
    monkeypatch.setattr(app_config, "SUPABASE_SECRET_KEY", legacy_jwt)

    assert app_storage._supabase_headers(content_type="application/json") == {
        "apikey": legacy_jwt,
        "Authorization": f"Bearer {legacy_jwt}",
        "Content-Type": "application/json",
    }
    assert supabase_auth._admin_headers() == {
        "apikey": legacy_jwt,
        "Authorization": f"Bearer {legacy_jwt}",
        "Content-Type": "application/json",
    }

    # 3. Verify HTTP calls with sb_secret_... keep user access-token Auth untouched
    captured_calls = []

    class DummyResponse:
        def __init__(self, status_code, payload):
            self.status_code = status_code
            self._payload = payload
            self.text = ""

        def json(self):
            return self._payload

    class DummyClient:
        def __init__(self, *args, **kwargs):
            pass

        def __enter__(self):
            return self

        def __exit__(self, exc_type, exc, tb):
            return False

        def get(self, url, params=None, headers=None):
            captured_calls.append(("GET", url, dict(headers or {})))
            if "/auth/v1/admin/users" in url:
                return DummyResponse(200, {"users": []})
            return DummyResponse(200, {"id": "u-1", "email": "user@example.com"})

        def post(self, url, json=None, headers=None):
            captured_calls.append(("POST", url, dict(headers or {})))
            return DummyResponse(200, {"signedURL": "/object/sign/keepsake-media/test.png?token=abc"})

    monkeypatch.setattr(app_config, "SUPABASE_SECRET_KEY", "sb_secret_modern_opaque_key")
    monkeypatch.setattr(app_storage.httpx, "Client", DummyClient)
    monkeypatch.setattr(supabase_auth.httpx, "Client", DummyClient)

    signed = app_storage.create_signed_media_url("proj-1", "photos", "a.png")
    assert signed.startswith("https://demo-project.supabase.co/storage/v1/")
    assert supabase_auth.supabase_admin_find_user_by_email("nobody@example.com") is None
    user_res = supabase_auth.supabase_get_user_from_access_token("user-session-jwt")
    assert user_res["email"] == "user@example.com"

    storage_call = captured_calls[0]
    admin_call = captured_calls[1]
    user_call = captured_calls[2]

    assert storage_call[2]["apikey"] == "sb_secret_modern_opaque_key"
    assert "Authorization" not in storage_call[2]

    assert admin_call[2]["apikey"] == "sb_secret_modern_opaque_key"
    assert "Authorization" not in admin_call[2]

    assert user_call[2] == {
        "apikey": "sb_publishable_demo_key",
        "Authorization": "Bearer user-session-jwt",
    }


def test_15_personalized_cake_max_two_and_public_visibility(client: TestClient):
    from app.project_service import build_public_experience_payload

    # Create an isolated project for cake rules testing
    p_res = client.post(
        "/api/projects",
        json={
            "recipient_name": "Tara",
            "creator_name": "Aditya",
            "relationship_category": "friends",
            "relationship_label": "Best friend",
            "slug": "cake-rules-tara",
        },
    )
    assert p_res.status_code == 201
    proj = p_res.json()["project"]
    pid = proj["id"]

    # Studio sees all 8 default presets to pick from
    assert len(proj["cakes_config"]["cakes"]) >= 8
    client.put(f"/api/projects/{pid}/password", json={"password_mode": "none"})

    # 1. Selecting 0 cakes or >2 cakes must fail with HTTP 400
    assert (
        client.put(f"/api/projects/{pid}/cakes", json={"selected_cake_keys": []}).status_code
        == 400
    )
    assert (
        client.put(
            f"/api/projects/{pid}/cakes",
            json={"selected_cake_keys": ["chocolate-eclipse", "strawberry-bloom", "vanilla-pearl"]},
        ).status_code
        == 400
    )

    # 2. Select 1 cake -> persist across re-fetch -> publish -> public shows ONLY that 1 cake
    one_res = client.put(
        f"/api/projects/{pid}/cakes",
        json={"selected_cake_keys": ["strawberry-bloom"]},
    )
    assert one_res.status_code == 200
    re_one = client.get(f"/api/projects/{pid}").json()["project"]
    sel_one = [c["cake_key"] for c in re_one["cakes_config"]["cakes"] if c["is_selected"]]
    assert sel_one == ["strawberry-bloom"]

    pub_one = client.post(f"/api/projects/{pid}/publish")
    assert pub_one.status_code == 200

    guest = TestClient(app)
    exp_one = guest.get("/api/public/projects/cake-rules-tara/experience").json()["experience"]
    assert [c["cake_key"] for c in exp_one["cakes_config"]["cakes"]] == ["strawberry-bloom"]
    assert exp_one["cakes_config"]["allow_recipient_choice"] is False

    # 3. Select 2 cakes -> persist across re-fetch -> publish -> public shows ONLY those 2 cakes
    two_res = client.put(
        f"/api/projects/{pid}/cakes",
        json={"selected_cake_keys": ["chocolate-eclipse", "vanilla-pearl"]},
    )
    assert two_res.status_code == 200
    re_two = client.get(f"/api/projects/{pid}").json()["project"]
    sel_two = [c["cake_key"] for c in re_two["cakes_config"]["cakes"] if c["is_selected"]]
    assert sel_two == ["chocolate-eclipse", "vanilla-pearl"]

    assert client.post(f"/api/projects/{pid}/publish").status_code == 200
    exp_two = guest.get("/api/public/projects/cake-rules-tara/experience").json()["experience"]
    assert [c["cake_key"] for c in exp_two["cakes_config"]["cakes"]] == [
        "chocolate-eclipse",
        "vanilla-pearl",
    ]
    assert exp_two["cakes_config"]["allow_recipient_choice"] is True

    # 4. Upload a custom cake -> keeps max 2 selected, publishes & surfaces custom cake publicly
    up_cake = client.post(
        f"/api/projects/{pid}/cakes/upload",
        files={"file": ("my_cake.png", _make_png_bytes(160, 140), "image/png")},
        data={"name": "Tara Berry Custom"},
    )
    assert up_cake.status_code == 200
    after_up = up_cake.json()["project"]["cakes_config"]["cakes"]
    sel_after_up = [c for c in after_up if c["is_selected"]]
    assert len(sel_after_up) == 2
    assert any(c["name"] == "Tara Berry Custom" and c["custom_image_url"] for c in sel_after_up)

    assert client.post(f"/api/projects/{pid}/publish").status_code == 200
    exp_up = guest.get("/api/public/projects/cake-rules-tara/experience").json()["experience"]
    assert len(exp_up["cakes_config"]["cakes"]) == 2
    assert any(c["name"] == "Tara Berry Custom" for c in exp_up["cakes_config"]["cakes"])

    # 5. Legacy compatibility: multi-row project with 1 is_selected filters cleanly to 1 public cake
    legacy_payload = build_public_experience_payload(re_one)
    assert len(legacy_payload["cakes_config"]["cakes"]) == 1
    assert legacy_payload["cakes_config"]["cakes"][0]["cake_key"] == "strawberry-bloom"

    assert client.delete(f"/api/projects/{pid}").status_code == 200


def test_16_project_creation_idempotency_and_pool(client: TestClient, monkeypatch):
    from concurrent.futures import ThreadPoolExecutor
    import sys
    import types
    from app import config as app_config
    from app import database as app_db

    # 1. Sequential duplicate Idempotency-Key returns the exact same single project
    idem_key = "idem-test-create-123"
    r1 = client.post(
        "/api/projects",
        headers={"Idempotency-Key": idem_key},
        json={"recipient_name": "Idem Star", "creator_name": "Aditya"},
    )
    assert r1.status_code == 201
    p1 = r1.json()["project"]
    assert len(p1["cakes_config"]["cakes"]) >= 8
    assert len(p1["balloons"]) == 4

    r2 = client.post(
        "/api/projects",
        headers={"Idempotency-Key": idem_key},
        json={"recipient_name": "Idem Star", "creator_name": "Aditya"},
    )
    assert r2.status_code == 200
    assert r2.json().get("deduplicated") is True
    assert r2.json()["project"]["id"] == p1["id"]
    assert r2.json()["project"]["slug"] == p1["slug"]

    # 2. Concurrent burst with the same Idempotency-Key creates strictly ONE project
    burst_key = "idem-concurrent-burst-456"
    with ThreadPoolExecutor(max_workers=4) as pool:
        futs = [
            pool.submit(
                client.post,
                "/api/projects",
                headers={"Idempotency-Key": burst_key},
                json={"recipient_name": "Burst Friend", "creator_name": "Aditya"},
            )
            for _ in range(4)
        ]
        burst_res = [f.result() for f in futs]

    burst_ids = {res.json()["project"]["id"] for res in burst_res}
    assert len(burst_ids) == 1
    assert sorted(res.status_code for res in burst_res) == [200, 200, 200, 201]
    burst_pid = next(iter(burst_ids))

    # Clean up both created test projects
    assert client.delete(f"/api/projects/{p1['id']}").status_code == 200
    assert client.delete(f"/api/projects/{burst_pid}").status_code == 200

    # 3. Verify _PgConnectionPool reuses healthy connections, rolls back dirty state, and closes cleanly
    created_conns = []

    class FakeInfo:
        def __init__(self, status=0):
            self.transaction_status = status

    class FakeRawConn:
        def __init__(self):
            self.closed = False
            self.broken = False
            self.rollbacks = 0
            self.info = FakeInfo(status=1)  # dirty INTRANS triggers rollback on release

        def rollback(self):
            self.rollbacks += 1
            self.info.transaction_status = 0

        def close(self):
            self.closed = True

    fake_psycopg = types.ModuleType("psycopg")
    fake_rows = types.ModuleType("psycopg.rows")
    fake_pq = types.ModuleType("psycopg.pq")
    fake_pq.TransactionStatus = types.SimpleNamespace(IDLE=0)
    fake_rows.dict_row = object()

    def fake_connect(*args, **kwargs):
        c = FakeRawConn()
        created_conns.append(c)
        return c

    fake_psycopg.connect = fake_connect
    monkeypatch.setitem(sys.modules, "psycopg", fake_psycopg)
    monkeypatch.setitem(sys.modules, "psycopg.rows", fake_rows)
    monkeypatch.setitem(sys.modules, "psycopg.pq", fake_pq)
    monkeypatch.setattr(app_config, "DATABASE_URL", "postgresql://demo:pass@localhost:5432/postgres")

    app_db.close_db_pool()
    c1 = app_db.get_connection()
    c1.close()
    assert created_conns[0].rollbacks == 1
    assert created_conns[0].closed is False

    c2 = app_db.get_connection()
    c2.close()
    stats = app_db.get_pg_pool_stats()
    assert stats["created"] == 1
    assert stats["reused"] == 1
    assert stats["idle"] == 1

    app_db.close_db_pool()
    assert created_conns[0].closed is True
    assert app_db.get_pg_pool_stats()["active"] is False










