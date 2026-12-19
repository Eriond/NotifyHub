"""Resolve only unambiguous push registrations owned by the authenticated account."""
from collections import Counter
from homeassistant.util import slugify


def devices(hass):
    result = {}
    entries = hass.config_entries.async_entries("mobile_app")
    names = {e.entry_id: slugify("mobile_app_" + e.data.get("device_name", "")) for e in entries}
    counts = Counter(names.values())
    for e in entries:
        uid = e.data.get("user_id")
        service = names[e.entry_id]
        if not uid or counts[service] != 1 or not hass.services.has_service("notify", service):
            continue
        if e.data.get("os_name", "").lower() not in ("android", "ios", "ipados"):
            continue
        result[e.entry_id] = (uid, e.data["device_name"], service,
                              e.data["os_name"].lower() in ("ios", "ipados"))
    return result
