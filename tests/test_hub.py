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

    async def test_catalogue(self):
        from custom_components.notifyhub import manage, service
        spec = yaml.safe_load((root/"custom_components/notifyhub/services.yaml").read_text())
        self.assertIn("register",spec)
        self.conn.user.is_admin=False
        msg=dict(id=1,revision=0,operation="create",event_id="utility.warm",
                 data=dict(category="Utility",name="Too warm",default="notify"))
        await manage(self.h,self.conn,msg)
        self.conn.send_error.assert_called_once()
        self.assertNotIn("utility.warm",self.hub.catalog)
        self.conn.user.is_admin=True
        await manage(self.h,self.conn,msg)
        self.assertEqual(self.hub.users["u"]["rules"]["utility.warm"],"notify")
        opts=service.async_set_service_schema.call_args.args[3]["fields"]["event"]["selector"]["select"]["options"]
        self.assertIn("utility.warm",[x["value"] for x in opts])
        self.hub.users["u"]["rules"]["utility.warm"]="off"
        await self.hub.register(NS(data=dict(event_id="utility.warm",name="Heat",category="Kitchen")))
        self.assertEqual(self.hub.users["u"]["rules"]["utility.warm"],"off")
        await self.hub.publish(NS(data=dict(event_id="utility.warm",message="test")))
        self.h.services.async_call.assert_awaited_once()
        self.assertEqual(self.h.services.async_call.await_args.args[1],"mobile_app_iphone")
        with self.assertRaises(ValueError):
            await self.hub.change("utility.warm",{"confirm":"utility.warm"},"delete")
        await self.hub.change("utility.warm",{"status":"archived"},"update")
        await self.hub.publish(NS(data=dict(event="utility.warm",message="test")))
        self.assertEqual(self.h.services.async_call.await_count,1)
        await self.hub.change("utility.warm",{"confirm":"utility.warm"},"delete")
        self.assertNotIn("utility.warm",self.hub.users["v"]["rules"])

    async def test_migration(self):
        import custom_components.notifyhub as nh
        previous=self.hub.users
        previous["v"]["rules"]["battery.daily"]="off"
        old,new=MagicMock(),MagicMock()
        new.async_load=AsyncMock(return_value=None)
        old.async_load=AsyncMock(return_value=previous)
        new.async_save=AsyncMock()
        from unittest.mock import patch
        with patch.object(nh,"Store",side_effect=[new,old,new]),patch.object(
                nh.panel_custom,"async_register_panel",new_callable=AsyncMock):
            await nh.async_setup_entry(self.h, NS(entry_id="old"))
            snapshot=new.async_save.await_args.args[0]
            self.assertEqual(snapshot["users"],previous)
            self.assertEqual(len(snapshot["catalog"]),3)
            new.async_load.return_value=snapshot
            await nh.async_setup_entry(self.h, NS(entry_id="old"))
            self.assertEqual(self.h.data["notifyhub"].users,previous)
            new.async_save.assert_awaited_once()

    async def test_import_and_personal_reminder(self):
        from custom_components.notifyhub import import_setup
        hub=self.hub
        hub.rev=1
        del hub.users["v"]
        self.conn.user.is_admin=True
        msg=dict(id=5, events={"demo.hot":dict(category="Demo",name="Hot")},
            profiles={"A":dict(device="a",rules={"demo.hot":"alarm"}),
                      "B":dict(device="b",rules={"demo.hot":"notify"})})
        await import_setup(self.h,self.conn,msg)
        self.assertEqual(hub.rev,2)
        await import_setup(self.h,self.conn,msg)
        self.conn.send_error.assert_called_once()
        await hub.change("demo.hot",{"name":"Too hot"},"update")
        await preferences(self.h,self.conn,dict(id=6,revision=3,save=msg["profiles"]["A"]))
        data=dict(event="demo.hot",message="test",broadcast=False,deliver_to={"A":True},
                  path="/history",open_label="See",buttons={"A":dict(action="LATER_A",title="Later")})
        await hub.publish(NS(data=data))
        mock=self.h.services.async_call
        mock.assert_awaited_once()
        packet=mock.await_args.args[2]["data"]
        self.assertEqual(packet["channel"],"alarm_stream")
        self.assertEqual(packet["clickAction"],"/history")
        self.assertEqual(packet["actions"][1]["action"],"LATER_A")
        data["deliver_to"]={"B":True}
        await hub.publish(NS(data=data))
        packet=mock.await_args.args[2]["data"]
        self.assertEqual(packet["url"],"/history")
        self.assertEqual(len(packet["actions"]),1)
        self.assertNotIn("push",packet)

    def test_rules(self):
        from custom_components.notifyhub.catalog import monitor,metadata
        key="freezer.warm"
        meta=metadata(key,dict(name="Warm",category="Freezer"))
        v=dict(entity="climate.freezer",attribute="current_temperature",
               op="above",reference="temperature",value="3",minutes="5")
        cfg=monitor(key,meta,v)
        t=cfg["triggers"][0]
        self.assertEqual(t["for"]["minutes"],5)
        self.assertIn("is_number",t["value_template"])
        self.assertIn(" + (3.0)",t["value_template"])
        self.assertEqual(cfg["actions"][0]["data"]["event"],key)
        v=dict(entity="sensor.demo",op="below",value="12")
        self.assertEqual(monitor(key,meta,v)["triggers"][0]["below"],12)
        v.update(op="is",value="on")
        self.assertEqual(monitor(key,meta,v)["triggers"][0]["to"],"on")
        for bad in (dict(message="{{ secret }}"),dict(minutes=-1),dict(entity="wrong")):
            with self.assertRaises(ValueError):monitor(key,meta,{**v,**bad})

if __name__=="__main__":unittest.main()
