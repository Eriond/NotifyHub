"""Event metadata and native HA automation generation. No sensor polling."""
import math
import re
from .policy import EVENTS

ID = re.compile(r"[a-z][a-z0-9_]{0,47}\.[a-z][a-z0-9_]{0,47}")
FIELD = re.compile(r"[a-zA-Z0-9_]{1,100}")


def seed():
    return {key: {"category": "Batteries", "name": labels[2], "description": "",
                  "default": "off", "status": "active", "escalates_to": "battery.critical" if key == "battery.low" else "",
                  "icon": "mdi:battery-outline"}
            for key, labels in EVENTS.items()}


def clean(value, size=100, required=True):
    if not isinstance(value, str) or len(value) > size or (required and not value.strip()):
        raise ValueError(f"Expected text up to {size} characters")
    if any(token in value for token in ("{{", "{%", "{#")):
        raise ValueError("Use plain text in the wizard")
    return value.strip()


def metadata(key, data, old=None):
    if not ID.fullmatch(key):
        raise ValueError("Use a permanent ID such as freezer.warm")
    base = {"escalates_to":"", "description": "", "status": "active", "default": "off",
            "icon": "mdi:bell-outline", **(old or {})}
    base.update({k: data[k] for k in ("category","name","description","default","icon","status","escalates_to")
                 if k in data})
    for k in ("category","name"):
        base[k] = clean(base.get(k))
    base["description"] = clean(base["description"], 400, False)
    if base["status"] not in ("active","disabled","archived"):
        raise ValueError("Invalid status")
    if base["default"] == "notification":
        base["default"] = "notify"
    if base["default"] not in ("off","notify","alarm"):
        raise ValueError("Invalid default")
    if not re.fullmatch(r"mdi:[a-z0-9-]{1,64}", base["icon"]):
        raise ValueError("Use an mdi: icon")
    return base


def number(value):
    v = float(value)
    if not math.isfinite(v) or abs(v) > 1e9:
        raise ValueError("Invalid threshold")
    return v


def monitor(key, meta, spec):
    entity = spec["entity"]
    if not re.fullmatch(r"[a-z][a-z0-9_]*\.[a-z0-9_]+", entity):
        raise ValueError("Invalid entity ID")
    def source(attr):
        if not attr:
            return f"states('{entity}')"
        if not FIELD.fullmatch(attr):
            raise ValueError("Invalid attribute")
        return f"state_attr('{entity}', '{attr}')"
    attr = spec.get("attribute","")
    left = source(attr)
    op = spec["op"]
    duration = int(spec.get("minutes",0))
    if not 0 <= duration <= 10080:
        raise ValueError("Choose 0 to 10080 minutes")
    if op == "is":
        trigger = {"trigger":"state","entity_id":entity,
                   "to":clean(spec["value"])}
        if attr:
            trigger["attribute"] = attr
    elif op in ("above","below"):
        limit = number(spec["value"])
        ref = spec.get("reference","")
        if not ref and not attr:
            trigger = {"trigger":"numeric_state", "entity_id":entity, op:limit}
        else:
            right = source(ref) if ref else "0"
            sign = ">" if op == "above" else "<"
            expr = (f"has_value('{entity}') and is_number({left}) and is_number({right}) "
                    f"and ({left} | float) {sign} (({right} | float) + ({limit}))")
            trigger = {"trigger":"template","value_template":"{{ " + expr + " }}"}
    else:
        raise ValueError("Unknown comparison")
    if duration:
        trigger["for"] = {"minutes":duration}
    message = clean(spec.get("message") or meta["name"], 400)
    return {"alias": "NotifyHub · " + meta["category"] + " · " + meta["name"],
            "description": "NotifyHub [" + key + "]", "mode":"single",
            "triggers":[trigger],"conditions":[],
            "actions":[{"action":"notifyhub.publish","data":{
                "event":key,"title":meta["name"],"message":message + " · {{ " + left + " }}"}}]}
