import { FolderOpen, Search, X } from 'lucide-react';

const TABS = [['all', 'All'], ['video', 'Videos'], ['audio', 'Audio'], ['image', 'Images']];

export default function LibraryToolbar({ counts, kind, query, sort, onKind, onQuery, onSort, onAdd, busy }) {
  return (
    <div className="lib-toolbar">
      <div className="lib-toolbar-row">
        <label className="lib-search">
          <Search size={16} aria-hidden="true" />
          <input type="search" placeholder="Search your media" value={query} onChange={(e) => onQuery(e.target.value)} aria-label="Search media" />
          {query && <button type="button" className="icon-ghost" onClick={() => onQuery('')} aria-label="Clear search"><X size={15} /></button>}
        </label>
        <button type="button" className="primary-button lib-add" onClick={onAdd} disabled={busy}><FolderOpen size={16} /> Add media</button>
      </div>
      <div className="lib-toolbar-row">
        <div className="lib-tabs" role="tablist" aria-label="Media type">
          {TABS.map(([value, label]) => (
            <button key={value} type="button" role="tab" aria-selected={kind === value} className={kind === value ? 'active' : ''} onClick={() => onKind(value)}>
              {label}<span>{counts[value]}</span>
            </button>
          ))}
        </div>
        <select className="lib-sort" value={sort} onChange={(e) => onSort(e.target.value)} aria-label="Sort media">
          <option value="added">Recently added</option>
          <option value="name">Name</option>
          <option value="size">Largest</option>
          <option value="duration">Longest</option>
          <option value="date">Newest file</option>
        </select>
      </div>
    </div>
  );
}
