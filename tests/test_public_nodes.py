"""Public-set tests. Run: python3 tests/test_public_nodes.py"""

import importlib.util
import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
spec = importlib.util.spec_from_file_location(
    "wpc_public", ROOT / "__init__.py", submodule_search_locations=[str(ROOT)]
)
pkg = importlib.util.module_from_spec(spec)
sys.modules["wpc_public"] = pkg
spec.loader.exec_module(pkg)

FAILURES = []


def check(name, actual, expected):
    if actual == expected:
        print(f"  ok: {name}")
    else:
        FAILURES.append(name)
        print(f"  FAIL: {name}\n    expected: {expected!r}\n    actual:   {actual!r}")


print("(a) public node set")
check(
    "5 nodes registered",
    sorted(pkg.NODE_CLASS_MAPPINGS),
    [
        "WeeklyPromptBatch",
        "WeeklyPromptCalendar",
        "WeeklyPromptList",
        "WeeklyPromptLoraSwitch",
        "WeeklyPromptLoraSwitchBatch",
    ],
)
check("display names match", sorted(pkg.NODE_DISPLAY_NAME_MAPPINGS),
      sorted(pkg.NODE_CLASS_MAPPINGS))
check("web directory", pkg.WEB_DIRECTORY, "./js")

cal = sys.modules["wpc_public.weekly_prompt_calendar"]
lst = sys.modules["wpc_public.weekly_prompt_list"]
bat = sys.modules["wpc_public.weekly_prompt_batch"]
lsw = sys.modules["wpc_public.weekly_prompt_lora_switch"]

print("(b) calendar / list / batch")
data = {
    "selected_key": "Mon_1",
    "base_prompt": "a quiet garden",
    "Mon_1": "morning light",
    "Mon_1_label": "morning [lora:my_lora]",
    "Mon_2": "evening light",
    "Mon_2_label": "evening [lora:evening_set]",
}
prompt, calendar_data = cal.WeeklyPromptCalendar().build(json.dumps(data))
check("calendar prompt", prompt, "a quiet garden, morning light")
check("calendar data roundtrip", json.loads(calendar_data)["selected_key"], "Mon_1")

list_out = lst.WeeklyPromptList().expand(calendar_data, "Mon", False)
check("list prompts", list_out[0],
      ["a quiet garden, morning light", "a quiet garden, evening light"])
check("list filenames strip tags", list_out[1], ["Mon_1_morning", "Mon_2_evening"])
check("list count", list_out[2], 2)
check("list labels", list_out[3],
      ["morning [lora:my_lora]", "evening [lora:evening_set]"])
batch_out = bat.WeeklyPromptBatch().batch(
    calendar_data, "Mon", "", 1, "fixed", 1, False)
check("batch count", batch_out[3], 2)
check("batch labels", batch_out[4],
      ["morning [lora:my_lora]", "evening [lora:evening_set]"])
check("batch cell keys", batch_out[5], ["Mon_1", "Mon_2"])

print("(c) label parsing and name map forms")
NAME_MAP = {
    "my_lora": {"file": "my_lora.safetensors", "model": 0.8, "clip": 0.6},
    "style_lora": "style_lora.safetensors",
    "evening_set": [
        {"name": "style_lora"},
        {"file": "extra.safetensors", "model": 0.5, "clip": 0.5},
    ],
}
# Use public parsing helpers if present; otherwise resolve through switch error paths.
parse_raw = lsw.parse_label_loras
NAME_MAP = lsw._parse_name_map(NAME_MAP)
parse = parse_raw
print(f"  info: parse helper={getattr(parse, '__name__', None)}")
check("strip tags", lsw.strip_lora_tags("morning [lora:my_lora]"), "morning")
check("strip none tag", lsw.strip_lora_tags("garden [lora:none]"), "garden")
check("strip no tag", lsw.strip_lora_tags("garden"), "garden")

check("parse name form", parse("morning [lora:my_lora]", NAME_MAP),
      [{"file": "my_lora.safetensors", "model": 0.8, "clip": 0.6}])
check("parse explicit form",
      parse("morning [lora:my_lora.safetensors@0.8/0.6]", NAME_MAP),
      [{"file": "my_lora.safetensors", "model": 0.8, "clip": 0.6}])
check("name and explicit match",
      parse("morning [lora:my_lora]", NAME_MAP),
      parse("morning [lora:my_lora.safetensors@0.8/0.6]", NAME_MAP))
check("parse combination", parse("evening [lora:evening_set]", NAME_MAP),
      [{"file": "style_lora.safetensors", "model": 1.0, "clip": 1.0},
       {"file": "extra.safetensors", "model": 0.5, "clip": 0.5}])
check("parse stacked order",
      [x["file"] for x in parse("evening [lora:style_lora] [lora:extra.safetensors@0.5/0.5]", NAME_MAP)],
      ["style_lora.safetensors", "extra.safetensors"])
check("parse no tag", parse("garden", NAME_MAP), None)
check("parse none", parse("garden [lora:none]", NAME_MAP), "none")

print("(d) switch pass-through without tag")
model, clip, applied = lsw.WeeklyPromptLoraSwitch().switch(
    "MODEL", "CLIP", json.dumps({"selected_key": "Mon_1", "Mon_1_label": "garden"}), ""
)
check("no tag model passthrough", model, "MODEL")
check("no tag clip passthrough", clip, "CLIP")
check("no tag applied", applied, "none")

model, clip, applied = lsw.WeeklyPromptLoraSwitch().switch(
    "MODEL", "CLIP",
    json.dumps({"selected_key": "Mon_1", "Mon_1_label": "garden [lora:none]"}), "",
)
check("none tag applied", applied, "none")

print("(e) examples are valid JSON with generic names")
for name in ["name_map.example.json", "workflow_single.api.json", "workflow_batch.api.json"]:
    obj = json.loads((ROOT / "examples" / name).read_text())
    check(f"example {name} loads", isinstance(obj, dict), True)

if FAILURES:
    print(f"\n{len(FAILURES)} FAILURES: {FAILURES}")
    sys.exit(1)
print("\nAll public tests passed.")
