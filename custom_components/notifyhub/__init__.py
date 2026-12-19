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

from .devices import devices
from .policy import DOMAIN, EVENTS, initial, packet, route, validate

_LOGGER = logging.getLogger(__name__)
URL = "/notifyhub-static/panel-0.1.2.js"
READY = "binary_sensor.notifyhub_ready"


async def async_setup(hass, config):
    await hass.http.async_register_static_paths([
        StaticPathConfig(URL, str(Path(__file__).with_name("panel.js")), False)])
    ws.async_register_command(hass, preferences)
    return True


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
            if "save" in msg and "test" in msg:
                raise ValueError("Save your preferences before testing")
            if "save" in msg:
                if msg.get("revision") != hub.rev:
                    raise ValueError("Reload before saving")
                data = msg["save"]
                validate(data, mine)
                new = {**hub.users, uid: {"device": data["device"], "rules": data["rules"]}}
                await hub.store.async_save(new)
                hub.users = new
                hub.rev += 1
            profile = hub.users.get(uid, initial(""))
            if "test" in msg:
                if profile["device"] not in mine:
                    raise ValueError("Select your phone first")
                await hub.send(uid, profile, "TEST · NotifyHub", "TEST · No action needed",
                               msg["test"] == "alarm")
            connection.send_result(msg["id"], {"devices": mine, "profile": profile,
                "events": EVENTS, "revision": hub.rev})
    except (ValueError, KeyError, TypeError, HomeAssistantError) as err:
        connection.send_error(msg["id"], "invalid_request", str(err))


class Hub:
    def __init__(self, hass, entry):
        self.hass = hass
        self.store = Store(hass, 1, f"{DOMAIN}.{entry.entry_id}")
        self.lock = asyncio.Lock()
        self.users = {}
        self.rev = 0

    async def send(self, uid, profile, title, message, alarm):
        phone = devices(self.hass).get(profile["device"])
        if not phone or phone[0] != uid:
            raise HomeAssistantError("Selected phone missing or reassigned")
        await self.hass.services.async_call("notify", phone[2],
            packet(title, message, alarm, phone[3]), blocking=True)

    async def publish(self, call):
        data = call.data
        async def deliver(uid, profile):
            mode = route(profile["rules"], data["event"])
            if mode != "off":
                await self.send(uid, profile, data["title"], data["message"], mode == "alarm")
        results = await asyncio.gather(*(deliver(uid, p) for uid, p in self.users.items()),
                                       return_exceptions=True)
        for result in results:
            if isinstance(result, BaseException):
                _LOGGER.error("NotifyHub delivery failed: %s", result)
        if any(isinstance(r, BaseException) for r in results):
            raise HomeAssistantError("One or more NotifyHub deliveries failed")


async def async_setup_entry(hass, entry):
    hub = Hub(hass, entry)
    stored = await hub.store.async_load()
    if stored is None:
        key, uid = entry.data["recipient"], entry.data["owner"]
        if devices(hass).get(key, (None,))[0] != uid:
            raise ConfigEntryNotReady("Waiting for the selected Companion phone")
        stored = {uid: initial(key)}
        await hub.store.async_save(stored)
    hub.users = stored
    await panel_custom.async_register_panel(hass, DOMAIN, "notifyhub-panel",
        sidebar_title="NotifyHub", sidebar_icon="mdi:bell-cog-outline",
        module_url=URL, embed_iframe=False)
    hass.data[DOMAIN] = hub
    service.async_register_admin_service(hass, DOMAIN, "publish", hub.publish,
        schema=vol.Schema({vol.Required("event"): vol.In(EVENTS),
                           vol.Required("title"): str, vol.Required("message"): str}))
    hass.states.async_set(READY, "on", {"friendly_name": "NotifyHub", "device_class": "running"})
    return True


async def async_unload_entry(hass, entry):
    hass.states.async_remove(READY)
    hass.services.async_remove(DOMAIN, "publish")
    frontend.async_remove_panel(hass, DOMAIN)
    hass.data.pop(DOMAIN, None)
    return True


async def async_remove_entry(hass, entry):
    await Store(hass, 1, f"{DOMAIN}.{entry.entry_id}").async_remove()
