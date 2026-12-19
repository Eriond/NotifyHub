# NotifyHub

**Choose which Home Assistant events reach your phone, and which ones are loud enough to wake you.**

One person can get a quiet notification when the freezer warms up. Someone else can choose an alarm or switch that alert off. Everyone uses the same Home Assistant rule.

<!-- ha-marketplace:exclude-start -->
## Install

1. [Open NotifyHub in Home Assistant Marketplace](https://my.home-assistant.io/redirect/marketplace_repository/?owner=Eriond&repository=NotifyHub&category=integration) and select your Home Assistant instance. You can also add `https://github.com/Eriond/NotifyHub` as a custom **Integration** repository.
2. Install NotifyHub and restart Home Assistant.
3. In **Settings → Devices & services → Add integration**, choose **NotifyHub**. Select the first phone, then refresh your browser.

Use Home Assistant 2026.11 or newer. Each person needs their own Home Assistant account and a phone registered in the Companion app.
<!-- ha-marketplace:exclude-end -->

## Try it on your phone

Open **NotifyHub → My notifications** in the sidebar. Choose your phone, change a setting and press **Save**. Use **Test notification** to check delivery.

| Choice | What happens |
| --- | --- |
| Off | No message |
| Notification | A normal push using your phone’s settings |
| Alarm | An urgent alert that may sound even in silent mode |
| Both | A notification now and an alarm if a linked follow-up event occurs |

Your phone controls quiet hours. **Test alarm** can be loud. Other users choose their own phone and preferences.

## Create your first alert without writing code

Suppose you want a warning if a door stays open for five minutes.

1. As an administrator, open **Manage events → New event**. Enter *Doors* and *Door left open*. Save.
2. Select **Create rule** for the new event. Choose your door sensor and **State → Equals**. Enter `on` for a binary door sensor and **5** minutes.
3. Select **Preview**, then **Create automation**. Home Assistant now watches the door.
4. In **My notifications**, choose **Notification** for *Door left open* and save.

**Already have an automation?** Add **NotifyHub → Publish event** to its actions, choose the event and enter a message. Replace any previous send step for the same alert to avoid duplicates.

## Good to know

- The three battery entries are examples ready to connect. Installing NotifyHub alone does not monitor batteries or schedule a summary.
- New events start off unless an administrator chooses another default. All users can see active events, so keep messages appropriate for the household.
- Edit the rule in **Settings → Automations & scenes**. Pausing an event stops delivery. Archiving it hides it and keeps preferences. Deleting it leaves the HA automation in place.

[More examples, integrations and troubleshooting](docs/guide.md)
