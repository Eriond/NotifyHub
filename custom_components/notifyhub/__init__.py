"""NotifyHub pilot. The host automation owns detection and message text."""
import asyncio
import logging
from pathlib import Path

try:
    import probatio as vol
except ImportError:
    import voluptuous as vol
from homeassistant.components import frontend, panel_custom, websocket_api as ws
from homeassistant.components.http import StaticPathConfig
from homeassistant.exceptions import ConfigEntryNotReady, HomeAssistantError
from homeassistant.helpers import service
from homeassistant.helpers.storage import Store

from .catalog import seed, metadata, monitor
from .devices import devices
from .policy import DOMAIN, EVENTS, initial, packet, route, validate

_LOGGER = logging.getLogger(__name__)
URL = "/notifyhub-static/panel-0.2.0.js"
READY = "binary_sensor.notifyhub_ready"


async def async_setup(hass, config):
    await hass.http.async_register_static_paths([
        StaticPathConfig(URL, str(Path(__file__).with_name("panel.js")), False)])
    ws.async_register_command(hass, preferences)
    ws.async_register_command(hass, manage)
    ws.async_register_command(hass, import_setup)
    return True


def describe(hass, catalog):
    options = [{"value": key, "label": m["category"] + " · " + m["name"] + " (" + key + ")"}
               for key, m in catalog.items() if m["status"] == "active"]
    fields = {"event":{"name":"Event","required":True,
                       "selector":{"select":{"options":options,"custom_value":True}}},
              "title":{"name":"Title","selector":{"text":{}}},
              "message":{"name":"Message","required":True,"selector":{"text":{"multiline":True}}}}
    service.async_set_service_schema(hass, DOMAIN, "publish",
        {"name":"Publish event","description":"Send according to personal subscriptions.","fields":fields})


@ws.websocket_command({
    vol.Required("type"): "notifyhub/manage",
    vol.Required("operation"): vol.In(["create","update","delete","preview"]),
    vol.Required("event_id"): str, vol.Required("revision"): int,
    vol.Optional("data"): dict, vol.Optional("monitor"): dict,
})
@ws.async_response
async def manage(hass, connection, msg):
    if not connection.user.is_admin:
        connection.send_error(msg["id"], "unauthorized", "Administrator required")
        return
    try:
        hub = hass.data[DOMAIN]
        key, op = msg["event_id"], msg["operation"]
        async with hub.lock:
            if msg["revision"] != hub.rev:
                raise ValueError("Reload before saving")
            if op == "preview":
                spec = msg["monitor"]
                if not hass.states.get(spec["entity"]):
                    raise ValueError("Choose an existing entity")
                result = monitor(key, hub.catalog[key], spec)
            else:
                await hub.change(key, msg.get("data",{}), op)
                result = {"revision":hub.rev}
        connection.send_result(msg["id"], result)
    except (ValueError, KeyError, TypeError, HomeAssistantError) as err:
        connection.send_error(msg["id"], "invalid_request", str(err))


@ws.websocket_command({
    vol.Required("type"): "notifyhub/preferences",
    vol.Optional("save"): dict, vol.Optional("revision"): int,
    vol.Optional("test"): vol.In(["notify", "alarm"]),
})
@ws.async_response
async def preferences(hass, connection, msg):
    hub = hass.data.get(DOMAIN)
    if hub is None:
        connection.send_error(msg["id"], "offline", "NotifyHub offline")
        return
    uid = connection.user.id
    mine = {k: v[1] for k, v in devices(hass).items() if v[0] == uid}
    try:
        async with hub.lock:
            shown = {k:m for k,m in hub.catalog.items() if m["status"] != "archived"}
            profile = hub.users.get(uid, {"device":"", "rules":{}})
            if "save" in msg:
                if "test" in msg or msg.get("revision") != hub.rev:
                    raise ValueError("Reload before saving")
                data = msg["save"]
                validate(data, mine, shown)
                profile = {**profile, "device":data["device"], "rules":{**profile["rules"], **data["rules"]}}
                await hub.persist(hub.catalog, {**hub.users, uid:profile})
            if "test" in msg:
                if profile["device"] not in mine:
                    raise ValueError("Select your phone first")
                await hub.send(uid, profile, "TEST · NotifyHub", "TEST · No action needed",
                               msg["test"] == "alarm")
            rules = {k:profile["rules"].get(k,m["default"]) for k,m in shown.items()}
            for k, item in shown.items():
                if rules[k] == "both" and rules.get(item["escalates_to"]) != "alarm":
                    rules[k] = "notify"
            labels = {k:(EVENTS[k] if k in EVENTS and m["name"] == EVENTS[k][2]
                         else [m["name"]]*3) for k,m in shown.items()}
            connection.send_result(msg["id"], {"devices":mine,
                "profile":{"device":profile["device"],"rules":rules},
                "events":labels, "revision":hub.rev,
                "catalog":hub.catalog if connection.user.is_admin else shown})
    except (ValueError, KeyError, TypeError, HomeAssistantError) as err:
        connection.send_error(msg["id"], "invalid_request", str(err))


@ws.websocket_command({
    vol.Required("type"): "notifyhub/import_setup",
    vol.Required("events"): dict, vol.Required("profiles"): dict,
})
@ws.async_response
async def import_setup(hass, connection, msg):
    """Import an existing installation only before the first edit."""
    if not connection.user.is_admin:
        connection.send_error(msg["id"], "unauthorized", "Administrator required")
        return
    try:
        hub = hass.data[DOMAIN]
        async with hub.lock:
            if hub.rev != 1 or hub.catalog != seed() or len(hub.users) != 1:
                raise ValueError("Requires untouched initial setup")
            catalog = {k:metadata(k, v) for k,v in msg["events"].items()}
            if not catalog or any(m["status"] != "active" for m in catalog.values()):
                raise ValueError("Expected active events")
            for m in catalog.values():
                follow = m["escalates_to"]
                if follow and (follow not in catalog or catalog[follow]["escalates_to"]):
                    raise ValueError("Invalid escalation")
            phones, users = devices(hass), {}
            for alias, profile in msg["profiles"].items():
                if not alias or not alias.isalnum() or not isinstance(profile, dict):
                    raise ValueError("Invalid alias or profile")
                validate(profile, phones, catalog)
                key = profile["device"]
                uid = phones[key][0]
                if uid in users:
                    raise ValueError("Each phone must belong to a separate account")
                users[uid] = {"alias":alias,"device":key,"rules":profile["rules"]}
            if not hub.users.keys() <= users.keys():
                raise ValueError("Missing original account")
            await hub.persist(catalog, users)
            describe(hass, catalog)
            connection.send_result(msg["id"], {"profiles":len(users),"events":len(catalog),"revision":hub.rev})
    except (ValueError, KeyError, TypeError, HomeAssistantError) as err:
        connection.send_error(msg["id"], "invalid_request", str(err))


class Hub:
    def __init__(self, hass, entry):
        self.hass = hass
        self.store = Store(hass, 1, f"{DOMAIN}.v2.{entry.entry_id}")
        self.lock = asyncio.Lock()
        self.users = {}
        self.catalog = seed()
        self.rev = 0

    async def persist(self, catalog, users):
        await self.store.async_save({"catalog":catalog,"users":users,"revision":self.rev+1})
        self.catalog, self.users = catalog, users
        self.rev += 1

    async def change(self, key, data, op):
        old = self.catalog.get(key)
        catalog = dict(self.catalog)
        users = {u:{**p,"rules":dict(p["rules"])} for u,p in self.users.items()}
        if op == "create" and old:
            raise ValueError("Event ID already exists")
        if op in ("update","delete") and not old:
            raise ValueError("Unknown event")
        if op == "delete":
            if old["status"] != "archived" or data.get("confirm") != key:
                raise ValueError("Archive and confirm the exact event ID first")
            if any(m.get("escalates_to") == key for m in catalog.values()):
                raise ValueError("Unlink the escalation event first")
            del catalog[key]
            for p in users.values():
                p["rules"].pop(key, None)
        else:
            meta = metadata(key, data, old)
            follow = meta["escalates_to"]
            if follow and (follow == key or follow not in catalog or catalog[follow]["escalates_to"]
                           or any(m["escalates_to"] == key for m in catalog.values())):
                raise ValueError("Choose a separate event without another escalation")
            if meta == old:
                return
            catalog[key] = meta
            if not old:
                for p in users.values():
                    p["rules"][key] = meta["default"]
        for p in users.values():
            if old and op != "delete" and old["escalates_to"] != catalog[key]["escalates_to"]:
                if p["rules"].get(key) == "both":
                    p["rules"][key] = "notify"
        await self.persist(catalog, users)
        describe(self.hass, self.catalog)

    async def register(self, call):
        async with self.lock:
            try:
                await self.change(call.data["event_id"], call.data, "upsert")
            except (TypeError, ValueError, KeyError) as err:
                raise HomeAssistantError(str(err)) from err

    async def send(self, uid, profile, title, message, alarm, options=None):
        phone = devices(self.hass).get(profile["device"])
        if not phone or phone[0] != uid:
            raise HomeAssistantError("Selected phone missing or reassigned")
        payload = packet(title, message, alarm, phone[3])
        if options:
            extra = payload.setdefault("data", {})
            if "tag" in options:
                extra["tag"] = options["tag"]
            buttons = []
            if "path" in options:
                extra["url" if phone[3] else "clickAction"] = options["path"]
                if "open_label" in options:
                    buttons.append({"action":"URI","uri":options["path"],"title":options["open_label"]})
            button = options.get("buttons", {}).get(profile.get("alias"))
            if button:
                buttons.append(button)
            if buttons:
                extra["actions"] = buttons
        await self.hass.services.async_call("notify", phone[2], payload, blocking=True)

    async def publish(self, call):
        data = call.data
        key = data.get("event_id") or data.get("event")
        if not key or key not in self.catalog or ("event" in data and key != data["event"]):
            raise HomeAssistantError("Choose one registered NotifyHub event")
        meta = self.catalog[key]
        if meta["status"] != "active":
            return

        async def deliver(uid, profile):
            alias = profile.get("alias")
            if not data.get("deliver_to", {}).get(alias, data.get("broadcast", True)):
                return
            mode = route(profile["rules"], key)
            if mode != "off":
                await self.send(uid, profile, data.get("title") or meta["name"], data["message"], mode == "alarm", data if any(k in data for k in ("path","tag","buttons")) else None)
        results = await asyncio.gather(*(deliver(uid, p) for uid, p in self.users.items()),
                                       return_exceptions=True)
        for result in results:
            if isinstance(result, BaseException):
                _LOGGER.error("NotifyHub delivery failed: %s", result)
        if any(isinstance(r, BaseException) for r in results):
            raise HomeAssistantError("One or more NotifyHub deliveries failed")


async def async_setup_entry(hass, entry):
    hub = Hub(hass, entry)
    snapshot = await hub.store.async_load()
    if snapshot is None:
        profiles = await Store(hass, 1, f"{DOMAIN}.{entry.entry_id}").async_load()
        if profiles is None:
            key, uid = entry.data["recipient"], entry.data["owner"]
            if devices(hass).get(key, (None,))[0] != uid:
                raise ConfigEntryNotReady("Waiting for the selected Companion phone")
            profiles = {uid:initial(key)}
        await hub.persist(seed(), profiles)
    else:
        hub.catalog, hub.users, hub.rev = snapshot["catalog"], snapshot["users"], snapshot["revision"]
    await panel_custom.async_register_panel(hass, DOMAIN, "notifyhub-panel",
        sidebar_title="NotifyHub", sidebar_icon="mdi:bell-cog-outline",
        module_url=URL, embed_iframe=False)
    hass.data[DOMAIN] = hub
    service.async_register_admin_service(hass, DOMAIN, "publish", hub.publish,
        schema=vol.Schema({vol.Optional("event"): str, vol.Optional("event_id"): str,
                           vol.Optional("title"): str, vol.Required("message"): str,
                           vol.Optional("tag"): str, vol.Optional("open_label"): str,
                           vol.Optional("path"): vol.Match(r"^/[a-zA-Z0-9_-]+(?:/[a-zA-Z0-9_-]+)*$"),
                           vol.Optional("broadcast"): bool, vol.Optional("deliver_to"): {str:bool},
                           vol.Optional("buttons"): {str:{vol.Required("action"):vol.Match(r"^[A-Z0-9_]+$"),
                                                          vol.Required("title"):str}}}))
    service.async_register_admin_service(hass, DOMAIN, "register", hub.register,
        schema=vol.Schema({vol.Required("event_id"):str,vol.Required("name"):str,
            vol.Required("category"):str,vol.Optional("description"):str,
            vol.Optional("icon"):str,vol.Optional("default"):str,vol.Optional("escalates_to"):str}))
    describe(hass, hub.catalog)
    hass.states.async_set(READY, "on", {"friendly_name": "NotifyHub", "device_class": "running"})
    return True


async def async_unload_entry(hass, entry):
    hass.states.async_remove(READY)
    hass.services.async_remove(DOMAIN, "publish")
    hass.services.async_remove(DOMAIN, "register")
    frontend.async_remove_panel(hass, DOMAIN)
    hass.data.pop(DOMAIN, None)
    return True


async def async_remove_entry(hass, entry):
    await Store(hass, 1, f"{DOMAIN}.{entry.entry_id}").async_remove()
    await Store(hass, 1, f"{DOMAIN}.v2.{entry.entry_id}").async_remove()
