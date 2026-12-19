# NotifyHub

Personal notification subscriptions for Home Assistant. The first release handles battery warnings. Each signed-in user can choose a Companion app phone, adjust delivery per event and send a test to their saved phone. Profiles are stored locally in Home Assistant.

**Pilot · 0.1.1** — The panel is available in English, Swedish and Norwegian. Your automations supply the message text. No device discovery or battery monitoring automations are installed by this component.

<!-- ha-marketplace:exclude-start -->
## Installation

[Open NotifyHub in Home Assistant Marketplace](https://my.home-assistant.io/redirect/marketplace_repository/?owner=Eriond&repository=NotifyHub&category=integration)

1. Select the intended Home Assistant instance. In Settings → Marketplace, add `https://github.com/Eriond/NotifyHub` as a custom repository of type Integration.
2. Install NotifyHub and restart Home Assistant Core.
3. Go to Settings → Devices & services → Add integration → NotifyHub.
4. Choose the initial recipient and refresh the browser to see NotifyHub in the sidebar.

Manual installation uses the same steps after copying `custom_components/notifyhub` into the instance's `config/custom_components` directory and restarting.
<!-- ha-marketplace:exclude-end -->

## Subscription behaviour

The initial recipient's account starts with ordinary notifications for every event. Other accounts start unsubscribed. Each user can select one of their own registered iOS or Android Companion app phones. Give each phone a unique registration name. A missing or ambiguous phone is never silently reassigned.

| Event | When your automation should publish it |
| --- | --- |
| `battery.low` | Battery crosses from above 10% to 6–10% |
| `battery.critical` | Battery crosses from above 5% to 5% or below |
| `battery.daily` | A scheduled summary of batteries at 10% or below |

Choose Off, Notification or Alarm per event. **Both** on the 10% row also sets the 5% row to Alarm. A direct drop from above 10% to 5% or below should publish only the critical event. The summary time displayed in this pilot assumes a 09:00 schedule.

Quiet hours belong to the phone. Alarms use iOS critical sound or Android's alarm stream and may sound even in silent mode. Phone permissions and channel settings affect delivery. The panel test buttons send real pushes. A successful service call does not confirm receipt.

## Connect an automation

Replace the existing send step with a single dispatch. Keep your detector and schedule unchanged. This example uses a generic sensor and preserves an existing notification route when the component is unloaded.

```yaml
actions:
  - if:
      - condition: template
        value_template: "{{ is_state('binary_sensor.notifyhub_ready', 'on') }}"
    then:
      - action: notifyhub.publish
        data:
          event: battery.low
          title: Low battery
          message: "The hallway sensor needs a new battery."
    else:
      - action: persistent_notification.create
        data:
          title: Low battery
          message: "The hallway sensor needs a new battery."
```

The readiness flag indicates that the component is loaded. It does not detect a failed phone delivery. The publish action is for administrator calls and automations. Every signed-in user with a registered phone can subscribe to this shared catalogue. Only publish content appropriate for those users.

## Maintenance

Disable the integration to return to the fallback route. Restore the original automation actions before uninstalling. Removing the integration entry deletes stored subscriptions. No personal automation files or credentials are required in this repository.

## Development checks

Run from the repository root with PyYAML and voluptuous for Python, and jsdom 26 for Node.

```sh
python tests/test_hub.py
node tests/panel.cjs
```

These checks use simulated Home Assistant services and a DOM. Verify the actual installation with the panel's notification test before relying on delivery.
