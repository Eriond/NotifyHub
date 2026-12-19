"""Pure routing rules. A critical threshold can also escalate the earlier warning."""

DOMAIN = "notifyhub"
EVENTS = {
    "battery.low": ("Batteri högst 10 %", "Batteri maks 10 %", "Battery at or below 10%"),
    "battery.critical": ("Batteri högst 5 %", "Batteri maks 5 %", "Battery at or below 5%"),
    "battery.daily": ("Daglig sammanfattning kl. 09", "Daglig oversikt kl. 09", "Daily summary at 09:00"),
}
MODES = ("off", "notify", "alarm", "both")


def initial(device):
    return {"device": device, "rules": dict.fromkeys(EVENTS, "notify" if device else "off")}


def route(rules, event):
    mode = rules.get(event, "off")
    if mode == "both":
        return "notify"
    return mode


def packet(title, message, alarm, ios):
    data = {"title": title, "message": message}
    if alarm:
        data["data"] = (
            {"push": {"sound": {"name": "default", "critical": 1, "volume": 1.0}}}
            if ios else {"channel": "alarm_stream", "priority": "high", "ttl": 600}
        )
    return data


def validate(profile, allowed, catalogue=None):
    rules = profile["rules"]
    if profile["device"] not in allowed or set(rules) != set(EVENTS if catalogue is None else catalogue):
        raise ValueError("Invalid phone or event")
    links = ({"battery.low":"battery.critical"} if catalogue is None else
             {k:m.get("escalates_to") for k,m in catalogue.items()})
    for key, mode in rules.items():
        if mode not in MODES or (mode == "both" and rules.get(links.get(key)) != "alarm"):
            raise ValueError("Invalid subscription")
