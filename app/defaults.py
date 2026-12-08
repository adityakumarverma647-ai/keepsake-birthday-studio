"""Default presets, cake catalog, themes, section order, and optional writing suggestions."""

DEFAULT_CAKE_CATALOG = [
    {
        "cake_key": "chocolate-eclipse",
        "name": "Chocolate Eclipse",
        "description": "Dark, fudgy, and celebratory with golden shimmer drizzle.",
        "style_preset": "chocolate-eclipse",
    },
    {
        "cake_key": "strawberry-bloom",
        "name": "Strawberry Bloom",
        "description": "Fresh, blush-pink buttercream with sweet berry swirls.",
        "style_preset": "strawberry-bloom",
    },
    {
        "cake_key": "vanilla-pearl",
        "name": "Vanilla Pearl",
        "description": "Simple, elegant, and comforting ivory Chantilly tiers.",
        "style_preset": "vanilla-pearl",
    },
    {
        "cake_key": "red-velvet",
        "name": "Red Velvet Classic",
        "description": "Rich crimson sponge layered with silky cream cheese frosting.",
        "style_preset": "red-velvet",
    },
    {
        "cake_key": "rainbow-cake",
        "name": "Rainbow Confetti",
        "description": "Bright pastel rainbow layers packed with festive sprinkles.",
        "style_preset": "rainbow-cake",
    },
    {
        "cake_key": "floral-cake",
        "name": "Floral Meadow",
        "description": "Delicate piped blossoms over soft buttercream tiers.",
        "style_preset": "floral-cake",
    },
    {
        "cake_key": "minimal-pastel",
        "name": "Minimal Pastel",
        "description": "Clean modern rose-and-cream frosted silhouette.",
        "style_preset": "minimal-pastel",
    },
    {
        "cake_key": "cartoon-cake",
        "name": "Comic Pastel",
        "description": "Playful illustrated outline cake with joyful sprinkles.",
        "style_preset": "cartoon-cake",
    },
]

DEFAULT_SECTION_ORDER = [
    {"key": "secret_entry", "label": "Secret Entry", "enabled": True},
    {"key": "birthday_reveal", "label": "Birthday Reveal", "enabled": True},
    {"key": "personal_welcome", "label": "Personal Welcome", "enabled": True},
    {"key": "cake_experience", "label": "Cake Selection & Cutting", "enabled": True},
    {"key": "balloon_wishes", "label": "Balloon Wishes", "enabled": True},
    {"key": "special_surprise", "label": "Special Surprise", "enabled": True},
    {"key": "photo_memories", "label": "Photo Memories", "enabled": True},
    {"key": "video_memories", "label": "Video Memories", "enabled": True},
    {"key": "personal_letter", "label": "Personal Letter", "enabled": True},
    {"key": "final_celebration", "label": "Final Celebration", "enabled": True},
]

DEFAULT_THEME_CONFIG = {
    "preset": "blush-celebration",
    "background_color": "#FFF3F0",
    "card_color": "#FFFFFF",
    "primary_color": "#EC2380",
    "light_pink": "#FCE3EE",
    "heading_color": "#241421",
    "secondary_text": "#89818A",
    "gold_accent": "#EBCB75",
    "heading_font": "Playfair Display",
    "body_font": "Plus Jakarta Sans",
    "letter_font": "Caveat",
    "gallery_layout": "horizontal-hanging",
    "photo_frame_deco": "floral-gold",
    "video_frame_style": "balloon-hanging",
    "content_bg_style": "auto",  # auto | glass | colored | decorative | card
    "panel_color": "#FCE3EE",
    "panel_opacity": 0.78,
    "decoration_style": "full-party",  # full-party | scrapbook | minimal-elegant | starry
    "balloon_size": "large",  # medium | large | xl
    "balloon_quantity": 5,
    "sparkles_enabled": True,
}

DEFAULT_ANIMATION_CONFIG = {
    "intensity": "balanced",  # gentle | balanced | festive
    "confetti_enabled": True,
    "floating_balloons_enabled": True,
    "cake_assembly_enabled": True,
    "cake_cuts_required": 2,
    "heart_scratch_enabled": True,
    "reduced_motion_respect": True,
    "transition_style": "smooth-fade",
}

DEFAULT_INTRO_CONFIG = {
    "gate_heading": "A little surprise is waiting for you!",
    "gate_subtitle": "Enter your secret code to step inside.",
    "envelope_heading": "There's something special waiting for you",
    "envelope_subtitle": "A personalized birthday celebration made with love & memories.",
    "envelope_button_text": "Open Your Surprise ✨",
    "question_heading": "Do you want a birthday surprise?",
    "question_yes_text": "YES !! 🎉",
    "question_no_text": "NO!! 🙈",
    "heart_scratch_instruction": "A little something, for you",
    "reveal_eyebrow": "It's officially your day ✨",
    "reveal_heading": "Happy Birthday,",
    "reveal_subtitle": "A little collection of memories, smiles, surprises and everything that makes today special.",
    "reveal_button_text": "Let's Celebrate ✨",
    "dark_room_enabled": True,
    "dark_room_heading": "Shhh... The room is waiting for you.",
    "dark_room_subtitle": "Someone left the lights off on purpose.",
    "envelope_intro_enabled": True,
    "cake_heading": "Choose a Birthday Cake 🎂",
    "cake_pick_instruction": "Select your favorite cake style to view it up close.",
    "cake_assemble_heading": "Your Birthday Cake 🎂",
    "cake_wish_heading": "Make a Birthday Wish ✨",
    "cake_wish_instruction": "Close your eyes, make a wish, and blow out the candles.",
    "cake_cut_heading": "Cut the Birthday Cake 🔪🎂",
    "cake_cut_instruction": "Swipe horizontally across the cake to cut a slice!",
    "cake_done_heading": "Yay! The cake is sliced! 🍰✨",
    "cake_done_message": "Fresh birthday cake slices ready to share — your birthday wish is on its way!",
    "balloon_heading": "Pop Each Birthday Balloon 🎈",
    "balloon_instruction": "Tap any balloon to pop it and reveal a wish!",
    "balloon_done_heading": "Every birthday wish is yours! 🎉",
    "gift_button_text": "Unwrap Your Gift Box 🎁",
    "photo_heading": "A Walk Along Our Memories",
    "photo_subtitle": "Scroll horizontally through every special moment.",
    "video_heading": "Moments & Messages in Motion",
    "video_subtitle": "Press play on any memory or birthday wish video.",
}

DEFAULT_SONG_SLIDE_CONFIG = {
    "enabled": False,
    "required": True,
    "min_listen_seconds": 22,
    "title": "A Song Just For You",
    "artist": "",
    "description": "Turn up the volume and listen to this special track I picked just for you.",
    "file_path": "",
    "public_url": "",
    "volume": 0.75,
}

DEFAULT_FINAL_CONFIG = {
    "heading": "Once Again, Happy Birthday!",
    "closing_message": "May this year bring you endless laughter, warm coffee dates, big wins, and every little joy you deserve.",
    "replay_button_text": "Relive the Memories",
    "final_photo_url": "",
}

BALLOON_IDEA_SUGGESTIONS = {
    "english": [
        "You make hard weeks feel a little lighter just by texting first",
        "You've never made our friendship feel like effort",
        "You celebrate my wins like they're your own",
        "You show up when it counts, every single time",
        "You remember the small things I mention once and forget I said",
        "You tell me the truth even when it's not the easy thing to say",
        "Every random hangout with you turns into my favorite memory",
        "Thank you for always being my safe space and biggest hype-person",
    ],
    "hinglish": [
        "Tere saath har boring din bhi mini festival ban jaata hai",
        "Bina bole samajh jaana tera superpower hai yaar",
        "Chahe kitna bhi busy ho, ek call pe hamesha mil jaati hai",
        "Teri hasi sunke half tension toh waise hi gayab ho jaati hai",
        "Har mushkil time mein tu silently saath khadi rahi hai",
        "Life mein kuch bhi change ho, hamari vibe kabhi nahi badalti",
    ],
}

LETTER_IDEA_SUGGESTIONS = {
    "english": [
        "I'm not usually one for sentimental messages, but this year I wanted to actually say it properly — you've stayed through phases of me that weren't always easy, and I don't take that lightly. Thank you for every late-night talk, every inside joke, and every moment you showed up without being asked.",
        "This friendship has never needed much explaining, but I wanted to put into words how much I appreciate having you around. You make ordinary days feel worth remembering, and I'm endlessly grateful I get to cheer you on for another trip around the sun.",
        "To my favorite human to laugh with: I hope this year brings you slow mornings, loud laughter, unexpected good news, and everything your heart has been quietly wishing for. No matter where life takes us, I'm always in your corner.",
    ],
    "hinglish": [
        "Main zyada emotional baatein bolta nahi hoon, par aaj tera birthday hai toh dil se bolna tha — har phase mein bina judge kiye saath rehne ke liye thank you. Tere bina itne saare memories itne special kabhi nahi hote.",
        "Hamari dosti ko kabhi zyada words ki zaroorat nahi padi, par tu sach mein mere liye ek blessing hai. Tere saath har nonsense plan aur late-night chai hamesha yaadgar ban jaati hai. Bas hamesha aise hi hasti rehna!",
    ],
}

RELATIONSHIP_OPTIONS = {
    "friends": ["Best friend", "Female friend", "Male friend", "Childhood friend", "College buddy", "Other"],
    "family": ["Sister", "Brother", "Mother", "Father", "Cousin", "Daughter", "Son", "Other"],
    "partner": ["Partner", "Fiance", "Wife", "Husband", "Other"],
}
