import json

NO_PREFIX_COLORS = {"none", "silver", "gold", "black", "white"}


def _load(raw):
    if isinstance(raw, dict):
        return raw
    try:
        return json.loads(raw or "{}")
    except json.JSONDecodeError:
        return {}


def _color_text(data):
    colors = [c for c in (data.get("selected_colors") or []) if c]
    if not colors or colors == ["none"]:
        return ""

    prefix = (data.get("selected_prefix") or "").strip()
    named = []
    for c in colors:
        if prefix and c not in NO_PREFIX_COLORS:
            named.append(f"{prefix} {c}")
        else:
            named.append(c)

    if len(named) == 1:
        return "The outfit is " + named[0]
    if len(named) == 2:
        return "The outfit is " + named[0] + " and " + named[1]
    return ""


class WeeklyPromptCalendar:
    CATEGORY = "prompt"
    FUNCTION = "build"
    RETURN_TYPES = ("STRING", "STRING")
    RETURN_NAMES = ("prompt", "calendar_data")

    @classmethod
    def INPUT_TYPES(cls):
        return {
            "required": {
                "calendar_data_store": ("STRING", {"default": "{}", "multiline": True}),
            }
        }

    def build(self, calendar_data_store):
        data = _load(calendar_data_store)
        key = data.get("selected_key") or "Mon_1"
        cell = (data.get(key) or "").strip()

        parts = [
            (data.get("base_prompt") or "").strip(),
            _color_text(data),
            cell,
            (data.get("end_prompt") or "").strip(),
        ]
        prompt = ", ".join(p for p in parts if p)

        # Keep the stored JSON as the source of truth for the list node.
        calendar_data = calendar_data_store if isinstance(calendar_data_store, str) else json.dumps(data)
        return (prompt, calendar_data)


NODE_CLASS_MAPPINGS = {
    "WeeklyPromptCalendar": WeeklyPromptCalendar,
}

NODE_DISPLAY_NAME_MAPPINGS = {
    "WeeklyPromptCalendar": "Weekly Prompt Calendar",
}