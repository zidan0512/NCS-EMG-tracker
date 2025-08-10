\
import React, { useEffect, useState } from 'react';
import { Pencil, Trash2, RefreshCw, Download } from 'lucide-react';
import Papa from 'papaparse';

type CaseItem = {
  id: string; // local id (timestamp) or sheetRow-{row}
  sheetRow?: number; // optional row number in sheet
  date: string;
  location: string;
  ncsCount: number;
  emgNotes: string;
  caseType: 'NCS' | 'EMG' | 'Both';
};

const DEFAULT_LOCATIONS = ['Techno Scan Mansoura', 'Techno Scan Benha', "Ro'ya Qanater"];

export default function App() {
  const [locations, setLocations] = useState<string[]>(DEFAULT_LOCATIONS);
  const [cases, setCases] = useState<CaseItem[]>([]);
  const [date, setDate] = useState(new Date().toISOString().slice(0,10));
  const [location, setLocation] = useState(DEFAULT_LOCATIONS[0]);
  const [ncsCount, setNcsCount] = useState<number>(1);
  const [emgNotes, setEmgNotes] = useState('');
  const [appsScriptUrl, setAppsScriptUrl] = useState(''); // Apps Script base URL
  const [statusMsg, setStatusMsg] = useState('');
  const [filterStart, setFilterStart] = useState('');
  const [filterEnd, setFilterEnd] = useState('');
  const [filterLocation, setFilterLocation] = useState('all');
  const [editing, setEditing] = useState<CaseItem | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    const saved = localStorage.getItem('ncs_emg_cases_full');
    if (saved) setCases(JSON.parse(saved));
    const savedLocations = localStorage.getItem('ncs_emg_locations_full');
    if (savedLocations) setLocations(JSON.parse(savedLocations));
    const savedUrl = localStorage.getItem('ncs_emg_apps_url');
    if (savedUrl) setAppsScriptUrl(savedUrl);
  }, []);

  useEffect(() => {
    localStorage.setItem('ncs_emg_cases_full', JSON.stringify(cases));
  }, [cases]);

  useEffect(() => {
    localStorage.setItem('ncs_emg_locations_full', JSON.stringify(locations));
  }, [locations]);

  useEffect(() => {
    localStorage.setItem('ncs_emg_apps_url', appsScriptUrl);
  }, [appsScriptUrl]);

  // Helpers
  function applyFilters(items: CaseItem[]) {
    return items.filter(it => {
      if (filterLocation !== 'all' && it.location !== filterLocation) return false;
      if (filterStart) {
        if (new Date(it.date) < new Date(filterStart)) return false;
      }
      if (filterEnd) {
        if (new Date(it.date) > new Date(filterEnd)) return false;
      }
      return true;
    });
  }

  const filtered = applyFilters(cases);
  const totalNCS = filtered.reduce((s, i) => s + (i.ncsCount||0), 0);
  // EMG count: count items with emgNotes non-empty
  const totalEMG = filtered.reduce((s, i) => s + (i.emgNotes ? 1 : 0), 0);

  async function syncFromSheet() {
    if (!appsScriptUrl) { setStatusMsg('Apps Script URL not set'); return; }
    setLoading(true);
    try {
      const resp = await fetch(`${appsScriptUrl}?action=list`);
      const j = await resp.json();
      if (j.status === 'ok' && Array.isArray(j.data)) {
        // map sheet rows to CaseItem (sheet should return row numbers)
        const items = j.data.map((r:any) => ({
          id: `sheetRow-${r.row}`,
          sheetRow: r.row,
          date: r.date,
          location: r.location,
          ncsCount: Number(r.ncsCount) || 0,
          emgNotes: r.emgNotes || '',
          caseType: 'Both' as const
        }));
        // merge: keep local entries that are not from sheet, and replace sheet rows with updated ones
        const localNonSheet = cases.filter(c => !c.sheetRow);
        const merged = [...items, ...localNonSheet];
        setCases(merged);
        setStatusMsg('Synced from Google Sheets.');
      } else {
        setStatusMsg('No data or bad response from sheet.');
      }
    } catch (err:any) {
      setStatusMsg('Failed to sync: ' + err.toString());
    } finally { setLoading(false); }
  }

  async function sendToSheet(action: string, data: any) {
    if (!appsScriptUrl) return {ok:false, msg:'No URL'};
    try {
      const resp = await fetch(appsScriptUrl, {
        method: 'POST',
        headers: {'Content-Type':'application/json'},
        body: JSON.stringify({action, payload: data})
      });
      const j = await resp.json();
      return {ok: j.status === 'ok', data: j};
    } catch(err:any) {
      return {ok:false, msg: err.toString()};
    }
  }

  async function addCase(e?: React.FormEvent) {
    if (e) e.preventDefault();
    const newItem: CaseItem = {
      id: Date.now().toString(),
      date,
      location,
      ncsCount: ncsCount || 0,
      emgNotes,
      caseType: 'Both'
    };
    // optimistic add
    setCases(prev => [newItem, ...prev]);
    setStatusMsg('Saved locally.');
    // send to sheet
    if (appsScriptUrl) {
      const res = await sendToSheet('create', newItem);
      if (res.ok && res.data.insertedRow) {
        // update the local item with sheetRow id
        setCases(prev => prev.map(it => it.id === newItem.id ? {...it, id:`sheetRow-${res.data.insertedRow}`, sheetRow: res.data.insertedRow} : it));
        setStatusMsg('Saved to Google Sheets.');
      } else {
        setStatusMsg('Saved locally, failed to send to sheet.');
      }
    }
    setEmgNotes(''); setNcsCount(1);
  }

  function startEdit(item: CaseItem) {
    setEditing(item);
    setDate(item.date);
    setLocation(item.location);
    setNcsCount(item.ncsCount);
    setEmgNotes(item.emgNotes);
    window.scrollTo({top:0, behavior:'smooth'});
  }

  async function saveEdit() {
    if (!editing) return;
    const updated = {...editing, date, location, ncsCount, emgNotes};
    // update local
    setCases(prev => prev.map(p => p.id === editing.id ? updated : p));
    setStatusMsg('Updated locally.');
    // send update to sheet if sheetRow exists
    if (editing.sheetRow && appsScriptUrl) {
      const res = await sendToSheet('update', {...updated, sheetRow: editing.sheetRow});
      if (res.ok) setStatusMsg('Updated in Google Sheets.');
      else setStatusMsg('Updated locally, failed to update sheet.');
    }
    setEditing(null);
    setEmgNotes(''); setNcsCount(1);
  }

  async function deleteEntry(item: CaseItem) {
    if (!confirm('Delete this entry?')) return;
    // optimistic local delete
    setCases(prev => prev.filter(p => p.id !== item.id));
    setStatusMsg('Deleted locally.');
    if (item.sheetRow && appsScriptUrl) {
      const res = await sendToSheet('delete', {sheetRow: item.sheetRow});
      if (res.ok) setStatusMsg('Deleted from Google Sheets.');
      else setStatusMsg('Deleted locally, failed to delete from sheet.');
    }
  }

  function exportCSV() {
    const csv = Papa.unparse(filtered.map(f=>({date:f.date, location:f.location, ncsCount:f.ncsCount, emgNotes:f.emgNotes})));
    const blob = new Blob([csv], {type: 'text/csv;charset=utf-8;'});
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `ncs_emg_${new Date().toISOString().slice(0,10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  return (
    <div className="min-h-screen p-4">
      <header className="mb-4">
        <h1 className="text-2xl font-bold">NCS / EMG Tracker</h1>
        <p className="text-sm text-gray-600">Add, edit, delete, sync with Google Sheets, filter and export CSV.</p>
      </header>

      <section className="mb-4 bg-white p-4 rounded shadow">
        <label className="block mb-2">Google Sheets Apps Script URL (web app)</label>
        <input value={appsScriptUrl} onChange={e=>setAppsScriptUrl(e.target.value)} placeholder="https://script.google.com/..." className="w-full p-2 border rounded" />
        <div className="mt-2 flex gap-2">
          <button className="px-3 py-2 bg-blue-600 text-white rounded" onClick={()=>{ localStorage.setItem('ncs_emg_apps_url', appsScriptUrl); setStatusMsg('URL saved locally.'); }}>Save URL</button>
          <button className="px-3 py-2 border rounded" onClick={syncFromSheet}><RefreshCw size={16} /> Sync from Sheet</button>
          <button className="px-3 py-2 border rounded" onClick={()=>{ setCases([]); localStorage.removeItem('ncs_emg_cases_full'); setStatusMsg('Cleared local entries.'); }}>Clear Local</button>
        </div>
      </section>

      <form onSubmit={editing ? (e=>{e.preventDefault(); saveEdit();}) : addCase} className="mb-6 bg-white p-4 rounded shadow">
        <div className="grid grid-cols-1 gap-3">
          <label>Date
            <input type="date" value={date} onChange={e=>setDate(e.target.value)} className="w-full p-2 border rounded" />
          </label>
          <label>Location
            <select value={location} onChange={e=>setLocation(e.target.value)} className="w-full p-2 border rounded">
              {locations.map(loc => <option key={loc} value={loc}>{loc}</option>)}
            </select>
          </label>
          <label>Number of cases (NCS)
            <input type="number" min="0" value={ncsCount} onChange={e=>setNcsCount(Number(e.target.value))} className="w-full p-2 border rounded" />
          </label>
          <label>EMG Notes
            <textarea value={emgNotes} onChange={e=>setEmgNotes(e.target.value)} className="w-full p-2 border rounded" />
          </label>
          <div className="flex gap-2">
            <button className="px-4 py-2 bg-green-600 text-white rounded" type="submit">{editing ? 'Save Changes' : 'Save Entry'}</button>
            <button type="button" className="px-4 py-2 border rounded" onClick={()=>{ setEditing(null); setEmgNotes(''); setNcsCount(1); }}>Cancel</button>
          </div>
        </div>
      </form>

      <section className="mb-4 bg-white p-4 rounded shadow">
        <h2 className="font-semibold mb-2">Filters & Actions</h2>
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-4">
          <label>From
            <input type="date" value={filterStart} onChange={e=>setFilterStart(e.target.value)} className="w-full p-2 border rounded" />
          </label>
          <label>To
            <input type="date" value={filterEnd} onChange={e=>setFilterEnd(e.target.value)} className="w-full p-2 border rounded" />
          </label>
          <label>Location
            <select value={filterLocation} onChange={e=>setFilterLocation(e.target.value)} className="w-full p-2 border rounded">
              <option value="all">All</option>
              {locations.map(loc => <option key={loc} value={loc}>{loc}</option>)}
            </select>
          </label>
          <div className="flex items-end gap-2">
            <button className="px-3 py-2 border rounded" onClick={()=>{ setFilterStart(''); setFilterEnd(''); setFilterLocation('all'); }}>Clear Filters</button>
            <button className="px-3 py-2 border rounded" onClick={exportCSV}><Download size={16} /> Export CSV</button>
          </div>
        </div>
        <div className="mt-3 text-sm text-gray-700">
          <strong>Totals (filtered):</strong> NCS = {totalNCS} · EMG records = {totalEMG}
        </div>
      </section>

      <section className="mb-6">
        <h2 className="font-semibold mb-2">Entries ({filtered.length})</h2>
        {statusMsg && <div className="mb-2 text-sm text-green-700">{statusMsg}</div>}
        <div className="space-y-2">
          {filtered.length===0 && <div className="text-gray-500">No entries.</div>}
          {filtered.map(c => (
            <div key={c.id} className="bg-white p-3 rounded shadow">
              <div className="flex justify-between">
                <div>
                  <div className="font-medium">{c.location} — {c.date}</div>
                  <div className="text-sm text-gray-600">NCS: {c.ncsCount} {c.sheetRow && <span className="ml-2 text-xs text-gray-400">[sheet#{c.sheetRow}]</span>}</div>
                  {c.emgNotes && <div className="text-sm mt-1">{c.emgNotes}</div>}
                </div>
                <div className="flex flex-col gap-2 items-end">
                  <button className="text-blue-600" onClick={()=>startEdit(c)}><Pencil size={16}/> Edit</button>
                  <button className="text-red-600" onClick={()=>deleteEntry(c)}><Trash2 size={16}/> Delete</button>
                </div>
              </div>
            </div>
          ))}
        </div>
      </section>

      <footer className="text-xs text-gray-500">
        © {new Date().getFullYear()} NCS/EMG Tracker — Developed for you
      </footer>
    </div>
  );
}
