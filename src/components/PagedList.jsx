import { useState } from "react";
import { useLocation } from "react-router-dom";
import "../pages/CustomerPager.css";

export default function PagedList({ rows, filters, kind, children }) {
  const location = useLocation();
  const language = localStorage.getItem("afghan-power-language") || "fa";
  const pager = {
    fa: ["قبلی", "بعدی", "در هر صفحه", "صفحه", "از"],
    ps: ["مخکینی", "بل", "په هر مخ کې", "مخ", "له"],
    en: ["Previous", "Next", "Per page", "Page", "of"],
  }[language] || ["Previous", "Next", "Per page", "Page", "of"];
  const [size, setSize] = useState(25);
  const [selection, select] = useState(null);
  const key = JSON.stringify([location.key, ...filters]);
  const go = page => select({ key, page });
  const target = location.state?.searchTarget;
  const index = kind && target?.kind === kind
    ? rows.findIndex(row => String(row.id) === String(target.id)) : -1;
  const pages = Math.max(1, Math.ceil(rows.length / size));
  const requested = selection?.key === key ? selection.page : index < 0 ? 1 : Math.floor(index / size) + 1;
  const current = Math.min(requested, pages);
  const start = (current - 1) * size;
  const pageRows = rows.slice(start, start + size);
  return <>
    {rows.length > 10 && <nav className="customer-pager" aria-label={pager[3]}>
          <span aria-live="polite"><bdi>{rows.length ? start + 1 : 0}–{start + pageRows.length}</bdi> {pager[4]} {rows.length}</span>
          <label>{pager[2]} <select value={size} onChange={e => { setSize(Number(e.target.value)); go(1); }}>
            {[10, 25, 50, 100].map(n => <option key={n}>{n}</option>)}
          </select></label>
          <button type="button" disabled={current === 1} onClick={() => go(current - 1)}>{pager[0]}</button>
          <label>{pager[3]} <select value={current} onChange={e => go(Number(e.target.value))}>
            {Array.from({ length: pages }, (_, i) => <option key={i}>{i + 1}</option>)}
          </select> {pager[4]} {pages}</label>
          <button type="button" disabled={current === pages} onClick={() => go(current + 1)}>{pager[1]}</button>
        </nav>}
    {children(pageRows, start)}
  </>;
}
