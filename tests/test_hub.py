"""Exercise the actual integration with isolated HA service and storage doubles."""
import asyncio, json, sys, unittest, types
from pathlib import Path
from unittest.mock import MagicMock, AsyncMock
from types import SimpleNamespace as NS
import voluptuous as vol
import yaml

root = Path(__file__).resolve().parents[1]
sys.path.insert(0,str(root))
for key in ["homeassistant","homeassistant.components","homeassistant.components.http",
            "homeassistant.helpers","homeassistant.helpers.storage","homeassistant.exceptions",
            "homeassistant.util"]:
    sys.modules[key]=MagicMock()
sys.modules["homeassistant.exceptions"].HomeAssistantError=RuntimeError
sys.modules["homeassistant.util"].slugify=lambda x:x.lower().replace("-","_")
ws=sys.modules["homeassistant.components"].websocket_api
ws.websocket_command=lambda schema: lambda f:f
ws.async_response=lambda f:f
from custom_components.notifyhub import Hub, preferences, devices, initial, route, validate

def phone(k, uid, name, os="Android"):
    return NS(entry_id=k,data=dict(user_id=uid,device_name=name,os_name=os))

class TestHub(unittest.IsolatedAsyncioTestCase):
    def setUp(self):
        self.h=MagicMock()
        self.reg=[phone("a","u","ExamplePhone"),phone("b","v","iPhone","iOS")]
        self.h.config_entries.async_entries.return_value=self.reg
        self.h.services.async_call=AsyncMock()
        self.hub=Hub(self.h,NS(entry_id="pilot"))
        self.h.data={"notifyhub":self.hub}
        self.hub.users={"u":initial("a"),"v":initial("b")}
        self.hub.store.async_save=AsyncMock()
        self.conn=MagicMock()
        self.conn.user.id="u"

    async def test_isolation(self):
        await preferences(self.h,self.conn,{"id":1})
        self.assertEqual(self.conn.send_result.call_args.args[1]["devices"],{"a":"ExamplePhone"})
        await preferences(self.h,self.conn,{"id":2,"save":initial("b"),"revision":0})
        self.conn.send_error.assert_called_once()
        self.hub.store.async_save.assert_not_called()
        await preferences(self.h,self.conn,{"id":3,"save":initial("a"),"revision":0})
        self.hub.store.async_save.assert_awaited_once()
        await preferences(self.h,self.conn,{"id":4,"save":initial("a"),"revision":0})
        self.assertEqual(self.conn.send_error.call_count,2)

    async def test_routing(self):
        a,b=self.hub.users.values()
        a["rules"].update({"battery.low":"both","battery.critical":"alarm"})
        b["rules"].update({"battery.low":"off","battery.critical":"alarm"})
        call=NS(data=dict(event="battery.low",title="T",message="M"))
        await self.hub.publish(call)
        mock=self.h.services.async_call
        mock.assert_awaited_once_with("notify","mobile_app_examplephone",{"title":"T","message":"M"},blocking=True)
        mock.reset_mock()
        call.data["event"]="battery.critical"
        await self.hub.publish(call)
        self.assertEqual(mock.await_count,2)
        self.assertEqual(mock.await_args_list[0].args[2]["data"]["channel"],"alarm_stream")
        self.assertEqual(mock.await_args_list[1].args[2]["data"]["push"]["sound"]["critical"],1)

    async def test_wrong_owner_and_conflict(self):
        self.reg[0].data["user_id"]="other"
        with self.assertRaises(RuntimeError):
            await self.hub.send("u",initial("a"),"T","M",False)
        self.reg.append(phone("c","v","ExamplePhone"))
        self.assertNotIn("a",devices(self.h))
        self.h.services.async_call.assert_not_called()

    def test_modes(self):
        for event in initial("")["rules"]:
            self.assertEqual(route({},event),"off")
            for mode in ["off","notify","alarm"]:
                self.assertEqual(route({event:mode},event),mode)
        p=initial("a")
        p["rules"]["battery.daily"]="both"
        with self.assertRaises(ValueError): validate(p,{"a":"mine"})

    def test_catalogue(self):
        spec = yaml.safe_load((root/"custom_components/notifyhub/services.yaml").read_text())
        self.assertEqual(set(spec["publish"]["fields"]["event"]["selector"]["select"]["options"]),
                         set(initial("")["rules"]))

if __name__=="__main__":unittest.main()
