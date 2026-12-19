try:
    import probatio as vol
except ImportError:
    import voluptuous as vol
from homeassistant import config_entries
from .devices import devices
from .policy import DOMAIN


class NotifyHubFlow(config_entries.ConfigFlow, domain=DOMAIN):
    VERSION = 1

    async def async_step_user(self, user_input=None):
        await self.async_set_unique_id(DOMAIN)
        self._abort_if_unique_id_configured()
        choices = {k: v[1] for k, v in devices(self.hass).items()}
        if not choices:
            return self.async_abort(reason="no_devices")
        if user_input and user_input.get("recipient") in choices:
            key = user_input["recipient"]
            return self.async_create_entry(title="NotifyHub", data={
                "recipient": key, "owner": devices(self.hass)[key][0]})
        return self.async_show_form(step_id="user", data_schema=vol.Schema({
            vol.Required("recipient"): vol.In(choices)}))
