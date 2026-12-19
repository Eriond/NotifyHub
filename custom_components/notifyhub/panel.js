class NotifyHubPanel extends HTMLElement {
  constructor() {
    super();
    this.attachShadow({mode:"open"});
  }

  set hass(hass) {
    this.h = hass;
    if (!hass.user || this.uid === hass.user.id) return;
    this.uid = hass.user.id;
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
      </style>
      <header><ha-menu-button></ha-menu-button> NotifyHub</header>
      <main>
        <h1>${tr("Mina aviseringar","Mine varsler","My notifications")}</h1><p id="account"></p>
        <section><label class="line">${tr("Telefon","Telefon","Phone")}<select id="phone"></select></label>
          <small>${tr("Tysta tider styrs av telefonen. Larm kan höras även i ljudlöst läge.",
          "Stilletid styres av telefonen. Alarmer kan høres selv i lydløs modus.","Your phone controls quiet hours. Alarms may sound in silent mode.")}</small></section>
        <section><h2>${tr("Batterier","Batterier","Batteries")}</h2><div id="rows"></div>
          <p>${tr("Båda ger en notis vid 10 % och ett larm vid 5 %. Ett direkt fall till 5 % ger bara larmet.",
          "Begge gir et varsel ved 10 % og en alarm ved 5 %. Et direkte fall til 5 % gir kun alarmen.","Both sends a notification at 10% and an alarm at 5%. A direct fall to 5% or below only sends the alarm.")}</p>
        </section>
        <footer><button id="save" disabled>${tr("Spara","Lagre","Save")}</button><output role="status"></output></footer>
        <section><h2>${tr("Testa sparad telefon","Test lagret telefon","Test saved phone")}</h2>
          <footer><button id="notify">${tr("Testa notis","Test varsel","Test notification")}</button>
          <button id="alarm">${tr("Testa larm","Test alarm","Test alarm")}</button></footer></section>
      </main>`;
    const q = sel => root.querySelector(sel);
    q("ha-menu-button").hass = this.h;
    q("#account").textContent = this.h.user.name;
    const phone = q("#phone"), rules = {...d.profile.rules}, selects = {};
    phone.add(new Option(tr("Välj telefon","Velg telefon","Select phone"), ""));
    for (const [k,v] of Object.entries(d.devices)) phone.add(new Option(v,k));
    phone.value = d.profile.device;
    const dirty = () => {
      const changed = phone.value !== d.profile.device ||
        Object.keys(rules).some(key => rules[key] !== d.profile.rules[key]);
      q("#save").disabled = !changed || !phone.value;
      q("#notify").disabled = q("#alarm").disabled = changed || !phone.value;
      q("output").className = "";
      q("output").textContent = !phone.value
        ? tr("Välj en registrerad telefon.","Velg en registrert telefon.","Select a registered phone.")
        : changed ? tr("Ej sparat","Ikke lagret","Unsaved") : "";
    };
    phone.onchange = dirty;
    for (const [key,names] of Object.entries(d.events)) {
      const label = document.createElement("label");
      label.className = "line";
      label.textContent = names[n ? 1 : this.sv ? 0 : 2];
      const select = selects[key] = document.createElement("select");
      const opts = {off:tr("Av","Av","Off"), notify:tr("Notis","Varsel","Notification"), alarm:tr("Larm","Alarm","Alarm")};
      if (key === "battery.low") opts.both = tr("Båda","Begge","Both");
      for (const [k,v] of Object.entries(opts)) select.add(new Option(v,k));
      select.value = rules[key];
      select.onchange = () => {
        rules[key] = select.value;
        if (key === "battery.low" && select.value === "both")
          selects["battery.critical"].value = rules["battery.critical"] = "alarm";
        if (key === "battery.critical" && select.value !== "alarm" && rules["battery.low"] === "both")
          selects["battery.low"].value = rules["battery.low"] = "notify";
        dirty();
      };
      label.append(select);
      q("#rows").append(label);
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
}
if (!customElements.get("notifyhub-panel")) customElements.define("notifyhub-panel", NotifyHubPanel);
