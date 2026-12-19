# NotifyHub guide

## What runs where

An event names something people can subscribe to. A rule tells Home Assistant when to publish it. NotifyHub stores preferences locally, selects recipients and calls their Companion app notification services. The phone handles quiet hours, notification permissions and alarm sound.

The first selected account receives ordinary notifications for the three battery entries. People with no saved phone receive nothing. A newly registered event applies its default to existing profiles once. Renaming or re-registering preserves individual choices. Use unique Companion app device names. After replacing a phone, choose the new one and save.

## Two useful rules

**Freezer.** Choose the climate entity, then `current_temperature`, **Above**, reference `temperature` and offset `3`. Set the duration to five minutes. With a target of −18 °C, the threshold is strictly above −15 °C. Both attributes must be numeric. The trigger follows changes to the target.

**Battery.** Choose a battery percentage sensor, **State**, **Below** and `10`. This is strictly below 10%. For a whole-house summary or inclusive thresholds, keep your existing detector and add the publish action.

The wizard creates one standard HA automation per event. It reads the existing rule before writing and offers a link if it already exists. The preview shows the generated configuration. Edit that automation in HA for extra conditions, multiple sensors, recovery actions or schedules. HA triggers fire on a transition. A duration in progress can reset when HA restarts or automations reload. The wizard adds the measured value to the message.

## Escalation

Create the urgent event first. Edit the initial event and choose the urgent event under **Follow-up alarm**. Users can now choose **Both**, which also sets the follow-up row to Alarm. Each event needs its own trigger. NotifyHub does not start an extra timer. Switching the follow-up away from Alarm changes Both back to Notification.

For example, publish `battery.low` when a battery crosses 10%, and `battery.critical` when it crosses 5%. If it jumps straight to 5%, publish only the critical event. The separate `battery.daily` entry assumes your automation runs at 09:00.

## For automation authors

Register once or repeat at startup. The permanent ID has two lowercase parts separated by a dot. Keep it stable when changing labels.

```yaml
action: notifyhub.register
data:
  event_id: freezer.warm
  category: Freezer
  name: Temperature high
  default: "off"
```

Optional fields are `description`, `icon` (an mdi icon) and `escalates_to` (another event ID). Defaults are `off`, `notify` and `alarm`. Registration updates metadata without reactivating a paused or archived event. Other integrations can call the same HA action.

```yaml
action: notifyhub.publish
data:
  event: freezer.warm
  message: "Please check the freezer lid."
```

The title defaults to the event name. The original `event` field and the alternative `event_id` both work. Choose just one. Refresh an already open editor if its event list is stale. An unknown ID produces an error. Disabled and archived events suppress delivery.

## Maintenance

- Only administrators manage the event catalogue. An archived event can be permanently deleted by confirming its ID. Remove links to it and update publishing automations first.
- The panel has English, Swedish and Norwegian labels. You write the event names and notification messages.
- Version 0.2.0 imports 0.1.x profiles on first setup. Back up HA before upgrading. The original profiles remain available for rollback, but subsequent edits are stored separately.
- `binary_sensor.notifyhub_ready` indicates that the integration is loaded. It cannot confirm delivery. For important events keep an independent fallback when the integration is unavailable.
- The iOS app needs critical alert permission. Android uses the alarm stream. Test with your own phone before relying on alerts.
- To uninstall, first reconnect automations to a different delivery action. Removing the integration entry deletes its subscription and catalogue stores.

## Development

Run `python tests/test_hub.py` with PyYAML and voluptuous, and `node tests/panel.cjs` with jsdom 26. The tests use simulated HA services and a DOM. They do not send real notifications.

### Moving existing alerts

An administrator can import a catalogue and subscriptions once, before the first
edit on a fresh installation. The WebSocket command `notifyhub/import_setup`
takes an `events` object keyed by event ID (same metadata as Register) and a
`profiles` object keyed by short alphanumeric aliases. Each profile needs a
Companion config entry ID as `device` and a `rules` object with one delivery
mode per event. Include the setup account. Each phone must have a different
owner. This replaces the starter events in one save. Further imports are refused.

In Publish YAML, use `path` for a local dashboard route, `open_label` for a
history button and `tag` to replace an older alert. For individual reminders,
`buttons` maps aliases to action and title pairs. The automation handles the
button press. Set `broadcast: false` and `deliver_to: {A: true}` for a reminder
to A alone. With broadcast enabled, `deliver_to: {A: false}` skips A.
Personal subscription choices still apply.
