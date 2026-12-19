class NotifyHubPanel extends HTMLElement {
  constructor() {
    super();
    this.attachShadow({mode:"open"});
  }

  set hass(hass) {
    this.h = hass;
    if (!hass.user || this.uid === hass.user.id) return;
    this.uid = hass.user.id;
    this.admin = false;
    this.sv = /^sv/.test(hass.language || "");
    this.no = /^(nb|nn|no)/.test(hass.language || "");
    this.shadowRoot.textContent = "NotifyHub…";
    this.request({});
  }

  async request(args) {
    const uid = this.uid;
    const root = this.shadowRoot;
    const controls = [...root.querySelectorAll("button,select")].filter(el => !el.disabled);
    const save = root.querySelector("#save");
    const label = save?.textContent;
    controls.forEach(el => el.disabled = true);
    if (args.save) {
      save.setAttribute("aria-busy","true");
      save.textContent = this.no ? "Lagrer…" : this.sv ? "Sparar…" : "Saving…";
    }
    try {
      const result = await this.h.callWS({type:"notifyhub/preferences", ...args});
      if (this.uid !== uid) return;
      this.data = result;
      this.draw(args.test ? "TEST · OK" : args.save ? (this.no ? "Lagret" : this.sv ? "Sparat" : "Saved") : "");
      if (args.save) {
        const message = this.h.localize?.("ui.common.successfully_saved") ||
          (this.no ? "Innstillingene er lagret" : this.sv ? "Inställningarna har sparats" : "Settings saved");
        this.dispatchEvent(new CustomEvent("hass-notification", {
          bubbles:true, composed:true, detail:{message}
        }));
      }
    } catch (e) {
      if (this.uid !== uid) return;
      if (args.save) {
        controls.forEach(el => el.disabled = false);
        save.removeAttribute("aria-busy");
        save.textContent = label;
        const output = root.querySelector("output");
        output.className = "error";
        output.textContent = (this.no ? "Ikke lagret. " : this.sv ? "Inte sparat. " : "Not saved. ") +
          (e.message || String(e));
        return;
      }
      const error = document.createElement("p");
      error.textContent = e.message || String(e);
      const reload = document.createElement("button");
      reload.textContent = this.no ? "Last inn på nytt" : this.sv ? "Läs in igen" : "Reload";
      reload.onclick = () => this.request({});
      root.replaceChildren(error, reload);
    }
  }

  draw(status) {
    const root = this.shadowRoot, n = this.no, d = this.data;
    const tr = (sv, no, en) => n ? no : this.sv ? sv : en;
    this.tr = tr;
    this.catalog = d.catalog || {};
    root.innerHTML = `
      <style>
        :host{display:block;height:100%;overflow:auto;background:var(--primary-background-color);
          color:var(--primary-text-color);font:var(--ha-font-body-medium, 15px/1.45 system-ui)}
        header,footer,.line{display:flex;align-items:center;gap:12px}
        header{height:56px;padding:0 12px;background:var(--card-background-color);font-size:20px}
        main{max-width:680px;margin:26px auto;padding:0 16px 48px}
        section{background:var(--card-background-color);border:1px solid var(--divider-color);
          border-radius:16px;margin:16px 0;padding:16px 20px}
        h1{font-size:26px;margin:0} h2{font-size:17px;margin:0 0 8px}
        p,small{color:var(--secondary-text-color);margin:6px 0}
        .line{justify-content:space-between;padding:10px 0}
        .line+.line{border-top:1px solid var(--divider-color)}
        button,select{background:var(--secondary-background-color);color:inherit;
          border:1px solid var(--divider-color);border-radius:10px;padding:9px;font:inherit;min-height:44px}
        select{max-width:55%}button{cursor:pointer} button:disabled{opacity:.55;cursor:default}
        #save{padding:10px 22px;min-width:100px;font-weight:600}
        #save:disabled{background:var(--disabled-color,#8883);color:var(--disabled-text-color,#777);
          background:color-mix(in srgb,var(--primary-text-color,#888) 10%,transparent);
          border-color:transparent;opacity:1}
        #save:enabled,#save[aria-busy="true"]{background:var(--primary-color,#0288d1);
          color:var(--text-primary-color,#fff);border-color:transparent}
        #save:enabled:active,#save[aria-busy="true"]{filter:brightness(.80);transform:translateY(1px)}
        #save[aria-busy="true"]{cursor:progress}
        #save:focus-visible{outline:2px solid var(--primary-color);outline-offset:3px}
        output.error{color:var(--error-color)}
        #alarm{color:var(--error-color)}footer{flex-wrap:wrap}output{color:var(--primary-color)}
        @media(max-width:440px){.line{flex-wrap:wrap}select{max-width:100%}section{padding:14px}}
        nav{display:flex;gap:8px;flex-wrap:wrap;margin:0 0 24px}
        nav [aria-pressed=true],button.primary{background:var(--primary-color);color:var(--text-primary-color)}
        h1{line-height:1.2}h2{display:flex;align-items:center;gap:10px}
        span,code{overflow-wrap:anywhere}small{display:block;font-size:.86em}
        .settings{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(230px,100%),1fr));gap:16px}
        .settings label{display:grid;gap:5px;align-content:start}
        .settings input,.settings select{box-sizing:border-box;font:inherit;width:100%;max-width:none;
          border:1px solid var(--divider-color);border-radius:8px;padding:10px;min-width:0;
          background:var(--secondary-background-color);color:inherit;min-height:44px}
        button.primary:disabled{background:var(--secondary-background-color);color:var(--secondary-text-color)}
        button:enabled:active{filter:brightness(.85)}
        .tools{display:flex;gap:6px;flex-wrap:wrap;margin-top:12px}
        .event{padding:15px 0;border-top:1px solid var(--divider-color)}
        .event:first-of-type{border:0} .event code{font-size:.85em;color:var(--secondary-text-color)}
        .chips{font-size:.85em;color:var(--secondary-text-color)}
        a{color:var(--primary-color)} pre{white-space:pre-wrap;overflow-wrap:anywhere}
        [hidden]{display:none!important}
      </style>
      <header><ha-menu-button></ha-menu-button> NotifyHub</header>
      <main>
        <nav hidden></nav>
        <div id="personal">
        <h1>${tr("Mina aviseringar","Mine varsler","My notifications")}</h1><p id="account"></p>
        <section><label class="line">${tr("Telefon","Telefon","Phone")}<select id="phone"></select></label>
          <small>${tr("Tysta tider styrs av telefonen. Larm kan höras även i ljudlöst läge.",
          "Stilletid styres av telefonen. Alarmer kan høres selv i lydløs modus.","Your phone controls quiet hours. Alarms may sound in silent mode.")}</small></section>
        <div id="rows"></div>
        <footer><button id="save" disabled>${tr("Spara","Lagre","Save")}</button><output role="status"></output></footer>
        <section><h2>${tr("Testa sparad telefon","Test lagret telefon","Test saved phone")}</h2>
          <footer><button id="notify">${tr("Testa notis","Test varsel","Test notification")}</button>
          <button id="alarm">${tr("Testa larm","Test alarm","Test alarm")}</button></footer></section>
        </div>
        <div id="admin" hidden></div>
      </main>`;
    const q = sel => root.querySelector(sel);
    q("ha-menu-button").hass = this.h;
    q("#account").textContent = this.h.user.name;
    if (this.h.user.is_admin) {
      const nav = q("nav");
      nav.hidden = false;
      for (const [admin,label] of [[false,tr("Mina aviseringar","Mine varsler","My notifications")],
          [true,tr("Hantera händelser","Administrer hendelser","Manage events")]]) {
        const tab = document.createElement("button");
        tab.textContent = label;
        tab.setAttribute("aria-pressed", String(admin === this.admin));
        tab.onclick = () => {
          if (admin===this.admin) return;
          if ((this.dirty || this.formDirty) && !confirm(tr("Kasta ändringarna?","Forkast endringer?","Discard changes?"))) return;
          this.admin = admin;
          this.draw("");
        };
        nav.append(tab);
      }
    }
    const toolbar = q("nav");
    toolbar.hidden=false;
    const refresh = this.button(toolbar,tr("Uppdatera","Oppdater","Refresh"),async()=>{
      if ((this.dirty || this.formDirty) && !confirm(tr("Kasta ändringarna?","Forkast endringer?","Discard changes?"))) return;
      await this.request({});
    });
    refresh.style.marginInlineStart="auto";
    this.formDirty = this.dirty = false;
    if (this.admin && this.h.user.is_admin) {
      q("#personal").hidden = true;
      q("#admin").hidden = false;
      this.showAdmin();
      return;
    }
    const phone = q("#phone"), rules = {...d.profile.rules}, selects = {};
    phone.add(new Option(tr("Välj telefon","Velg telefon","Select phone"), ""));
    for (const [k,v] of Object.entries(d.devices)) phone.add(new Option(v,k));
    phone.value = d.profile.device;
    const dirty = () => {
      const changed = phone.value !== d.profile.device ||
        Object.keys(rules).some(key => rules[key] !== d.profile.rules[key]);
      this.dirty = changed;
      q("#save").disabled = !changed || !phone.value;
      q("#notify").disabled = q("#alarm").disabled = changed || !phone.value;
      q("output").className = "";
      q("output").textContent = !phone.value
        ? tr("Välj en registrerad telefon.","Velg en registrert telefon.","Select a registered phone.")
        : changed ? tr("Ej sparat","Ikke lagret","Unsaved") : "";
    };
    phone.onchange = dirty;
    const groups = new Map();
    const nameOf = key => d.events[key]?.[n ? 1 : this.sv ? 0 : 2] || key;
    const link = key => this.catalog[key]?.escalates_to ?? (key==="battery.low" ? "battery.critical" : "");
    for (const [key,names] of Object.entries(d.events)) {
      const meta = this.catalog[key] || {category:"Batteries"};
      const follow = link(key);
      if (!groups.has(meta.category)) {
        const section = document.createElement("section");
        const title = document.createElement("h2");
        title.textContent = this.category(meta.category);
        section.append(title);
        q("#rows").append(section);
        groups.set(meta.category,section);
      }
      const label = document.createElement("label");
      label.className = "line";
      const caption = document.createElement("span");
      caption.textContent = nameOf(key);
      const note = document.createElement("small");
      note.textContent = [meta.status==="disabled"?tr("Pausad","Pauset","Paused"):"",meta.description,
        d.events[follow]?tr("Båda: notis här, larm vid ","Begge: varsel her, alarm ved ","Both: notify here, alarm on ")+nameOf(follow):""].filter(Boolean).join(" · ");
      if (note.textContent) caption.append(note);
      label.append(caption);
      const select = selects[key] = document.createElement("select");
      const opts = {off:tr("Av","Av","Off"), notify:tr("Notis","Varsel","Notification"), alarm:tr("Larm","Alarm","Alarm")};
      if (d.events[follow]) opts.both = tr("Båda","Begge","Both");
      for (const [k,v] of Object.entries(opts)) select.add(new Option(v,k));
      select.value = rules[key];
      select.onchange = () => {
        rules[key] = select.value;
        if (select.value === "both") selects[follow].value = rules[follow] = "alarm";
        for (const source of Object.keys(rules)) {
          if (link(source) === key && select.value !== "alarm" && rules[source] === "both")
            selects[source].value = rules[source] = "notify";
        }
        dirty();
      };
      label.append(select);
      groups.get(meta.category).append(label);
    }
    q("#save").disabled = true;
    q("#save").onclick = () => this.request({save:{device:phone.value,rules},revision:d.revision});
    for (const test of ["notify","alarm"]) {
      q("#"+test).disabled = !phone.value;
      q("#"+test).onclick = () => {
        if (test === "alarm" && !confirm(tr("Spela ett högt testlarm nu?","Spill av en høy testalarm nå?","Sound a loud test alarm now?"))) return;
        this.request({test});
      };
    }
    q("output").textContent = status || (phone.value ? "" :
      tr("Välj en registrerad telefon.","Velg en registrert telefon.","Select a registered phone."));
  }
  category(name) {
    return name === "Batteries" ? this.tr("Batterier","Batterier","Batteries") : name;
  }

  el(parent,tag,text="",cls="") {
    const node = document.createElement(tag);
    node.textContent = text;
    if (cls) node.className = cls;
    parent.append(node);
    return node;
  }

  button(parent,title,fn,cls="") {
    const b = this.el(parent,"button",title,cls);
    b.type = "button";
    b.onclick = async () => {
      b.disabled = true;
      try { await fn(); }
      catch (err) {
        const out = this.shadowRoot.querySelector("#admin output");
        if (out) out.textContent = err.message || err.body?.message || String(err);
      } finally { b.disabled = false; }
    };
    return b;
  }

  command(operation,event_id,params={}) {
    return this.h.callWS({type:"notifyhub/manage",operation,event_id,revision:this.data.revision,...params});
  }

  async done() {
    this.formDirty = false;
    this.dispatchEvent(new CustomEvent("hass-notification",{bubbles:true,composed:true,
      detail:{message:this.h.localize?.("ui.common.successfully_saved") || this.tr("Sparat","Lagret","Saved")}}));
    await this.request({});
  }

  showAdmin() {
    const tr=this.tr, area=this.shadowRoot.querySelector("#admin");
    this.formDirty = false;
    area.replaceChildren();
    this.el(area,"h1",tr("Händelser","Hendelser","Events"));
    this.el(area,"p",tr("Skapa en händelse och koppla den till en automation.",
      "Opprett en hendelse og koble den til en automasjon.","Create an event, then connect it to an automation."));
    this.button(area,tr("+ Ny händelse","+ Ny hendelse","+ New event"),()=>this.editor(""),"primary");
    this.el(area,"output","","error");
    const groups=new Map();
    for(const [key,m] of Object.entries(this.catalog)) {
      if(!groups.has(m.category)) {
        const section=this.el(area,"section");
        this.el(section,"h2",this.category(m.category));
        groups.set(m.category,section);
      }
      const card=this.el(groups.get(m.category),"div","","event");
      const heading=this.el(card,"h2");
      this.el(heading,"ha-icon").setAttribute("icon",m.icon);
      this.el(heading,"span",this.data.events[key]?.[this.no?1:this.sv?0:2] || m.name);
      this.el(card,"code",key);
      if(m.status!=="active")this.el(card,"small",this.statuses()[m.status]);
      if(m.description)this.el(card,"p",m.description);
      const tools=this.el(card,"div","","tools");
      this.button(tools,tr("Redigera","Rediger","Edit"),()=>this.editor(key));
      if(m.status==="active")this.button(tools,tr("Skapa regel","Lag regel","Create rule"),()=>this.wizard(key));
      if(m.status==="archived")this.button(tools,tr("Radera","Slett","Delete"),async()=>{
        const answer=prompt(tr("Skriv ID för att radera alla prenumerationer. HA-regler finns kvar.",
          "Skriv ID for å slette alle abonnementer. HA-regler beholdes.",
          "Type the ID to delete this event and subscriptions. HA automations remain.")+" "+key);
        if(answer!==key)return;
        await this.command("delete",key,{data:{confirm:key}});
        await this.done();
      });
    }
  }

  statuses() {
    const t=this.tr;
    return {active:t("Aktiv","Aktiv","Active"),disabled:t("Pausad","Pauset","Paused"),
      archived:t("Arkiverad","Arkivert","Archived")};
  }

  form(title,submit,handler) {
    const tr=this.tr, area=this.shadowRoot.querySelector("#admin");
    area.replaceChildren();
    this.el(area,"h1",title);
    const form=this.el(area,"form"),body=this.el(form,"section"),grid=this.el(body,"div","","settings");
    const tools=this.el(form,"footer");
    const button=this.el(tools,"button",submit,"primary");
    button.type="submit";
    button.disabled=true;
    const back=this.button(tools,tr("Avbryt","Avbryt","Cancel"),()=>this.showAdmin());
    const error=this.el(form,"output","","error");
    error.setAttribute("role","alert");
    form.oninput=()=>{this.formDirty=true;button.disabled=false;error.textContent="";};
    form.onchange=form.oninput;
    const field=(name,label,value="",opts=null,required=true)=>{
      const group=this.el(grid,"label",label);
      const el=this.el(group,opts?"select":"input");
      el.name=name;el.required=required;
      if(opts)for(const [k,v] of Object.entries(opts))el.add(new Option(v,k));
      el.value=value;
      return el;
    };
    form.onsubmit=async ev=>{
      ev.preventDefault();
      if(button.disabled)return;
      const values=Object.fromEntries(new FormData(form));
      const active=[...this.shadowRoot.querySelectorAll("nav button,#admin input,#admin button,#admin select")].filter(x=>!x.disabled);
      active.forEach(x=>x.disabled=true);
      try {await handler(values);}
      catch(e){error.textContent=e.message || e.body?.message || String(e);}
      finally{active.forEach(x=>x.disabled=false);}
    };
    return {field,form,body,button,back,error};
  }

  editor(key) {
    const tr=this.tr, m=this.catalog[key]||{};
    const {field,form,body,button}=this.form(key?tr("Redigera händelse","Rediger hendelse","Edit event"):
      tr("Ny händelse","Ny hendelse","New event"),tr("Spara","Lagre","Save"),async ({event_id,...data})=>{
        await this.command(key?"update":"create",key||event_id,{data});
        await this.done();
      });
    const category=field("category",tr("Kategori","Kategori","Category"),m.category);
    category.maxLength=100;
    const cats=this.el(body,"datalist");cats.id="categories";
    for(const name of new Set(Object.values(this.catalog).map(x=>x.category)))this.el(cats,"option").value=name;
    category.setAttribute("list",cats.id);
    const name=field("name",tr("Namn","Navn","Name"),m.name);
    name.maxLength=100;
    const id=field("event_id",tr("Permanent ID","Permanent ID","Permanent ID"),key);
    id.readOnly=!!key;
    id.pattern="[a-z][a-z0-9_]{0,47}[.][a-z][a-z0-9_]{0,47}";
    id.placeholder="freezer.warm";
    let manual=!!key;
    id.oninput=()=>manual=!!id.value;
    const slug=s=>s.toLowerCase().replaceAll("ø","o").replaceAll("æ","ae").normalize("NFD")
      .replace(/[\u0300-\u036f]/g,"").replace(/[^a-z0-9]+/g,"_").replace(/^[^a-z]+|_+$/g,"").slice(0,48);
    name.oninput=category.oninput=()=>{if(!manual)id.value=slug(category.value)+"."+slug(name.value);};
    field("icon",tr("Ikon","Ikon","Icon"),m.icon||"mdi:bell-outline");
    field("description",tr("Beskrivning","Beskrivelse","Description"),m.description,null,false).maxLength=400;
    field("default",tr("Förval","Standardvalg","Default delivery"),m.default||"off",
      {off:tr("Av","Av","Off"),notify:tr("Notis","Varsel","Notification"),alarm:tr("Larm","Alarm","Alarm")});
    field("status","Status",m.status||"active",this.statuses());
    const links={"":tr("Ingen","Ingen","None")};
    for(const [k,v] of Object.entries(this.catalog))if(k!==key&&!v.escalates_to&&
        (v.status==="active"||k===m.escalates_to))links[k]=v.category+" · "+v.name;
    field("escalates_to",tr("Uppföljande larm","Oppfølgende alarm","Follow-up alarm"),m.escalates_to||"",links,false);
    this.el(body,"p",tr("Alla användare kan prenumerera. Förval ändrar inte sparade val.",
      "Alle brukere kan abonnere. Standardvalget endrer ikke lagrede valg.",
      "All users can subscribe. Defaults do not override saved choices."));
    const original=JSON.stringify([...new FormData(form)]);
    form.onchange=form.oninput=()=>{this.formDirty=JSON.stringify([...new FormData(form)])!==original;button.disabled=!this.formDirty;};
  }

  wizard(key) {
    const tr=this.tr, meta=this.catalog[key], id="notifyhub_"+key.replace(".","-");
    const path="config/automation/config/"+id;
    const link="/config/automation/edit/"+id;
    const {field,body,button,form,error}=this.form(tr("Skapa regel","Lag regel","Create rule"),
      tr("Förhandsvisa","Forhåndsvis","Preview"),async values=>{
        const cfg=await this.command("preview",key,{monitor:values});
        const preview=this.el(body,"div");
        this.el(preview,"h2",cfg.alias);
        
        const description=values.entity+(values.attribute?" · "+values.attribute:"")+" "+
          op.selectedOptions[0].textContent+" "+(values.reference?values.reference+" + ":"")+values.value+
          (Number(values.minutes)?" · "+values.minutes+" min":"");
        this.el(preview,"p",description);
        this.el(preview,"p",values.message);
        const details=this.el(preview,"details");
        this.el(details,"summary",tr("Visa HA-konfiguration","Vis HA-konfigurasjon","View HA configuration"));
        this.el(details,"pre",JSON.stringify(cfg,null,2));
        button.hidden=true;
        const create=this.button(preview,tr("Skapa automation","Opprett automasjon","Create automation"),async()=>{
          if(!form.isConnected)return;
          create.disabled=true;
          try {
            let exists=false;
            try { await this.h.callApi("GET",path); exists=true; }
            catch(err) { if(Number(err.status_code ?? err.status)!==404)throw err; }
            if(!exists) {
              await this.h.callApi("POST",path,cfg);
              await this.h.callApi("GET",path);
            }
            this.formDirty=false;
            preview.replaceChildren();
            this.el(preview,"p",exists?
              tr("Regeln finns redan. Inget skrevs över.","Regelen finnes allerede. Ingenting ble overskrevet.","Rule already exists. Nothing was overwritten."):
              tr("Automationen har skapats.","Automasjonen er opprettet.","Automation created."));
            this.el(preview,"a",tr("Öppna i Home Assistant","Åpne i Home Assistant","Open in Home Assistant")).href=link;
            form.querySelectorAll("input,select").forEach(x=>x.disabled=true);
            form.oninput=form.onchange=null;
          } catch(e) {error.textContent=e.message||e.body?.message||String(e);}
        },"primary");
        form.oninput=form.onchange=()=>{
          preview.remove();button.hidden=false;button.disabled=false;
          error.textContent="";this.formDirty=true;
        };
      });
    this.el(body,"p",tr("Regeln körs av Home Assistant. Ändra den senare under Automationer.",
      "Home Assistant kjører regelen. Rediger den senere under Automasjoner.",
      "Home Assistant runs the rule. Edit it later under Automations."));
    const entity=field("entity",tr("Entitet","Entitet","Entity"));
    const list=this.el(body,"datalist"); list.id="entity-list";entity.setAttribute("list",list.id);
    for(const [k,v] of Object.entries(this.h.states)){
      const opt=this.el(list,"option");opt.value=k;opt.label=v.attributes.friendly_name||k;
    }
    const attribute=field("attribute",tr("Mätvärde","Måleverdi","Value"),"",{},false);
    const op=field("op",tr("Villkor","Vilkår","Condition"),"above",{
      above:tr("Över","Over","Above"),below:tr("Under","Under","Below"),is:tr("Är","Er","Equals")});
    const ref=field("reference",tr("Jämför med","Sammenlign med","Compare with"),"",{},false);
    const value=field("value",tr("Gräns eller avvikelse","Grense eller avvik","Threshold or offset"));
    const minutes=field("minutes",tr("Tid i minuter","Tid i minutter","Duration in minutes"),"0");
    minutes.type="number";minutes.min=0;minutes.max=10080;minutes.step=1;
    field("message",tr("Meddelande","Melding","Message"),meta.name).maxLength=400;
    const update=()=>{
      value.type=op.value==="is"?"text":"number";value.step="any";
      ref.parentElement.hidden=op.value==="is";
      if(ref.parentElement.hidden)ref.value="";
    };
    entity.oninput=()=>{
      const state=this.h.states[entity.value];
      attribute.replaceChildren(new Option(tr("Tillstånd","Tilstand","State")+(state?" · "+state.state:""),""));
      ref.replaceChildren(new Option(tr("Fast värde","Fast verdi","Fixed value"),""));
      for(const [k,v] of Object.entries(state?.attributes||{})){
        if(typeof v!=="number"&&typeof v!=="string")continue;
        attribute.add(new Option(k+" · "+v,k));
        if(typeof v==="number")ref.add(new Option(k+" · "+v,k));
      }
    };
    entity.oninput();op.onchange=update;update();
    const lookup=async()=>{
      try {
        await this.h.callApi("GET",path);
        if (!form.isConnected) return;
        form.replaceChildren();
        this.el(form,"p",tr("Regeln finns redan.","Regelen finnes allerede.","A rule already exists for this event."));
        this.el(form,"a",tr("Öppna befintlig regel","Åpne eksisterende regel","Open existing rule")).href=link;
        this.button(this.el(form,"footer"),tr("Tillbaka","Tilbake","Back"),()=>this.showAdmin());
      } catch(e) {
        if(Number(e.status_code ?? e.status)!==404)error.textContent=e.message||e.error||String(e);
      }
    };
    lookup();
  }
}
if (!customElements.get("notifyhub-panel")) customElements.define("notifyhub-panel", NotifyHubPanel);
