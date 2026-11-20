/* =====================================================================
   LOCAL DATABASE — IndexedDB (inside this browser, no server).
   Object stores mirror the future SQLite tables in PROPOSAL.md.
   ===================================================================== */
const DB_NAME = "ci-monitor", DB_VERSION = 2; // v2 adds earnings + alerts (existing data is kept)
const STORES = {
  profiles: { keyPath: "id" },
  raw: { keyPath: "id", indexes: ["sourceId", "fetched"] },          // raw collected items (all sources)
  trials: { keyPath: "nctId" },                                       // current trial record + profileIds
  snapshots: { keyPath: "id", autoIncrement: true, indexes: ["nctId"] }, // never overwritten
  labels: { keyPath: "id", autoIncrement: true, indexes: ["setId"] },   // openFDA label versions
  notes: { keyPath: "eventId" },                                      // comments, tags, override per event
  views: { keyPath: "id" },                                           // saved filter views
  runs: { keyPath: "id", autoIncrement: true },                       // browser collection run log
  meta: { keyPath: "key" },
  earnings: { keyPath: "id" },                                        // earnings calls: documents + extracted statements
  alerts: { keyPath: "eventId" }                                      // alert history (one record per alerted event)
};

const db = {
  _db: null,
  open() {
    if (this._db) return Promise.resolve(this._db);
    return new Promise((res, rej) => {
      const rq = indexedDB.open(DB_NAME, DB_VERSION);
      rq.onupgradeneeded = () => {
        const d = rq.result;
        for (const [name, o] of Object.entries(STORES)) {
          if (d.objectStoreNames.contains(name)) continue;
          const s = d.createObjectStore(name, { keyPath: o.keyPath, autoIncrement: !!o.autoIncrement });
          (o.indexes || []).forEach(ix => s.createIndex(ix, ix));
        }
      };
      rq.onsuccess = () => {
        this._db = rq.result;
        // let a newer version of the app upgrade the database even if this tab stays open
        this._db.onversionchange = () => { this._db.close(); this._db = null; const m = document.getElementById("main"); if (m) m.insertAdjacentHTML("afterbegin", '<div class="banner">The dashboard was updated in another tab. Please reload this page.</div>'); };
        res(this._db);
      };
      rq.onerror = () => rej(rq.error);
      rq.onblocked = () => { const m = document.getElementById("main"); if (m) m.innerHTML = '<div class="banner">The dashboard needs to upgrade its local database, but another tab or window with the dashboard is still open. Close the other dashboard tabs, then reload this page. Your data is kept.</div>'; };
    });
  },
  async _tx(store, mode, fn) {
    const d = await this.open();
    return new Promise((res, rej) => {
      const t = d.transaction(store, mode), s = t.objectStore(store); let out;
      Promise.resolve(fn(s)).then(v => { out = v; });
      t.oncomplete = () => res(out); t.onerror = () => rej(t.error); t.onabort = () => rej(t.error);
    });
  },
  req(r) { return new Promise((res, rej) => { r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); }); },
  get(store, key) { return this._tx(store, "readonly", s => this.req(s.get(key))); },
  all(store) { return this._tx(store, "readonly", s => this.req(s.getAll())); },
  byIndex(store, ix, val) { return this._tx(store, "readonly", s => this.req(s.index(ix).getAll(val))); },
  put(store, val) { return this._tx(store, "readwrite", s => this.req(s.put(val))); },
  putMany(store, vals) { return this._tx(store, "readwrite", s => { vals.forEach(v => s.put(v)); }); },
  del(store, key) { return this._tx(store, "readwrite", s => this.req(s.delete(key))); },
  clear(store) { return this._tx(store, "readwrite", s => this.req(s.clear())); },
  async getMeta(key, dflt) { const r = await this.get("meta", key); return r ? r.value : dflt; },
  setMeta(key, value) { return this.put("meta", { key, value }); },
  async exportAll() { const out = {}; for (const s of Object.keys(STORES)) out[s] = await this.all(s); return out; },
  async importAll(data) { for (const s of Object.keys(STORES)) if (Array.isArray(data[s])) { await this.clear(s); await this.putMany(s, data[s]); } }
};
