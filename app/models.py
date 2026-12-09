from typing import Any, Dict, List, Literal, Optional
from pydantic import BaseModel, ConfigDict, Field


class AuthSetupRequest(BaseModel):
    email: str = Field(..., min_length=3, max_length=200)
    display_name: str = Field(..., min_length=1, max_length=100)
    password: str = Field(..., min_length=6, max_length=128)


class AuthLoginRequest(BaseModel):
    email: str = Field(..., min_length=3, max_length=200)
    password: str = Field(..., min_length=1, max_length=128)


class AuthSignupRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")
    display_name: str = Field(..., min_length=1, max_length=100)
    email: str = Field(..., min_length=3, max_length=200)
    password: str = Field(..., min_length=6, max_length=128)
    confirm_password: str = Field(..., min_length=6, max_length=128)


class ForgotPasswordRequest(BaseModel):
    email: str = Field(..., min_length=3, max_length=200)


class ResetPasswordRequest(BaseModel):
    token: str = Field(default="", max_length=500)
    access_token: str = Field(default="", max_length=4096)
    token_hash: str = Field(default="", max_length=500)
    new_password: str = Field(..., min_length=6, max_length=128)
    confirm_password: str = Field(..., min_length=6, max_length=128)


class ProjectCreateRequest(BaseModel):
    recipient_name: str = Field(default="", max_length=120)
    recipient_nickname: str = Field(default="", max_length=120)
    greeting_name: str = Field(default="", max_length=120)
    creator_name: str = Field(default="", max_length=120)
    relationship_category: Literal["friends", "family", "partner"] = "friends"
    relationship_label: str = Field(default="Best friend", max_length=80)
    birthday_date: str = Field(default="", max_length=40)
    age: Optional[int] = Field(default=None, ge=1, le=130)
    slug: Optional[str] = Field(default=None, max_length=80)


class ProjectCorePatch(BaseModel):
    recipient_name: Optional[str] = Field(default=None, max_length=120)
    recipient_nickname: Optional[str] = Field(default=None, max_length=120)
    greeting_name: Optional[str] = Field(default=None, max_length=120)
    creator_name: Optional[str] = Field(default=None, max_length=120)
    relationship_category: Optional[Literal["friends", "family", "partner"]] = None
    relationship_label: Optional[str] = Field(default=None, max_length=80)
    birthday_date: Optional[str] = Field(default=None, max_length=40)
    age: Optional[int] = Field(default=None, ge=1, le=130)
    clear_age: bool = False
    slug: Optional[str] = Field(default=None, max_length=80)
    status: Optional[Literal["draft", "published", "archived"]] = None
    thumbnail_url: Optional[str] = Field(default=None, max_length=500)


class AccessPasswordPatch(BaseModel):
    password_mode: Literal["pin", "keyword", "password", "none"]
    password_value: Optional[str] = Field(default=None, max_length=120)
    password_hint: str = Field(default="", max_length=200)


class WishItem(BaseModel):
    id: Optional[str] = None
    heading: str = Field(default="", max_length=200)
    subtitle: str = Field(default="", max_length=300)
    body: str = Field(default="", max_length=3000)
    image_url: str = Field(default="", max_length=500)


class WishesPatch(BaseModel):
    wishes: List[WishItem]


class CakeItem(BaseModel):
    id: Optional[str] = None
    cake_key: str = Field(..., max_length=80)
    name: str = Field(..., max_length=120)
    description: str = Field(default="", max_length=300)
    style_preset: str = Field(default="chocolate-eclipse", max_length=80)
    custom_image_url: str = Field(default="", max_length=500)
    is_selected: bool = False


class CakesPatch(BaseModel):
    allow_recipient_choice: Optional[bool] = None
    selected_cake_key: Optional[str] = None
    selected_cake_keys: Optional[List[str]] = None
    cakes: Optional[List[CakeItem]] = None


class BalloonItem(BaseModel):
    id: Optional[str] = None
    color: str = Field(default="#EC2380", max_length=30)
    emoji: str = Field(default="🎈", max_length=16)
    message: str = Field(..., min_length=1, max_length=400)


class BalloonsPatch(BaseModel):
    balloons: List[BalloonItem]


class SurprisePatch(BaseModel):
    style: Literal["mystery-machine", "gift-box"] = "mystery-machine"
    title: str = Field(default="A Special Surprise Just For You", max_length=200)
    subtitle: str = Field(default="", max_length=300)
    reveal_heading: str = Field(default="", max_length=200)
    reveal_message: str = Field(default="", max_length=2000)
    reveal_image_url: str = Field(default="", max_length=500)
    slot_symbols: List[str] = Field(default_factory=lambda: ["🎂", "✨", "🎁", "🎈", "💛", "🌟"])


class PhotoMetaPatch(BaseModel):
    caption: Optional[str] = Field(default=None, max_length=300)
    memory_date: Optional[str] = Field(default=None, max_length=60)
    sticker: Optional[str] = Field(default=None, max_length=20)
    layout_style: Optional[str] = Field(default=None, max_length=40)
    focal_point: Optional[str] = Field(default=None, max_length=30)


class ReorderRequest(BaseModel):
    ordered_ids: List[str]


class VideoMetaPatch(BaseModel):
    title: Optional[str] = Field(default=None, max_length=200)
    caption: Optional[str] = Field(default=None, max_length=300)
    category: Optional[Literal["memories", "wishes"]] = None


class LetterPatch(BaseModel):
    heading: str = Field(default="A Little Letter For You", max_length=200)
    opening_line: str = Field(default="", max_length=200)
    body: str = Field(default="", max_length=10000)
    closing_line: str = Field(default="", max_length=200)
    signature: str = Field(default="", max_length=120)
    letter_date: str = Field(default="", max_length=60)
    typing_speed: Literal["slow", "natural", "fast"] = "natural"


class SettingsPatch(BaseModel):
    theme_config: Optional[Dict[str, Any]] = None
    animation_config: Optional[Dict[str, Any]] = None
    section_order: Optional[List[Dict[str, Any]]] = None
    intro_config: Optional[Dict[str, Any]] = None
    final_config: Optional[Dict[str, Any]] = None
    song_slide_config: Optional[Dict[str, Any]] = None
    music_enabled: Optional[bool] = None
    sfx_enabled: Optional[bool] = None
    typing_sfx_enabled: Optional[bool] = None
    default_volume: Optional[float] = Field(default=None, ge=0.0, le=1.0)


class SongSlidePatch(BaseModel):
    enabled: Optional[bool] = None
    required: Optional[bool] = None
    min_listen_seconds: Optional[int] = Field(default=None, ge=5, le=120)
    title: Optional[str] = Field(default=None, max_length=160)
    artist: Optional[str] = Field(default=None, max_length=120)
    description: Optional[str] = Field(default=None, max_length=500)
    volume: Optional[float] = Field(default=None, ge=0.0, le=1.0)


class MusicTrackPatch(BaseModel):
    title: Optional[str] = Field(default=None, max_length=160)
    section_key: Optional[str] = Field(default=None, max_length=60)
    volume: Optional[float] = Field(default=None, ge=0.0, le=1.0)
    is_active: Optional[bool] = None
    is_primary: Optional[bool] = None
    loop_enabled: Optional[bool] = None


class SfxTrackPatch(BaseModel):
    volume: Optional[float] = Field(default=None, ge=0.0, le=1.0)
    is_enabled: Optional[bool] = None


class UnlockRequest(BaseModel):
    code: str = Field(default="", max_length=120)
