import { useEffect, useMemo, useState } from "react";
import { getDisplayCardName, getDisplayRarity } from "../../../src/utils/packGenerator.js";
import { Icon } from "./TradeControls.jsx";

export const refFor = ({ set, card }) => ({ setId: set.id, cardId: String(card.id) });
export const title = item => getDisplayCardName(item.card, item.set);
const byNumber = new Intl.Collator(undefined, { numeric:true, sensitivity:"base" });
const unique = values => [...new Set(values.filter(Boolean))].sort(byNumber.compare);

export default function TradePicker({ mode, items, listed, wanted, count, renderCard }) {
  const picking = mode === "pick";
  const tabs = picking ? ["All", "Wishlist", "Missing"] : mode === "mine" ? ["All", "Listed", "Unlisted"] : [];
  const [tab, setTab] = useState("All");
  const [search, setSearch] = useState("");
  const [open, setOpen] = useState(false);
  const [filters, setFilters] = useState({});
  const [limit, setLimit] = useState(18);
  useEffect(() => { setLimit(18); }, [tab, search, filters]);
  const { rarity, era, setId, sort, duplicates } = filters;
  const term = search.trim().toLowerCase();
  const index = useMemo(() => items.map(item => ({
    item, name:title(item), rarity:getDisplayRarity(item.card,item.set),
    text:[title(item), item.set.name, "#" + item.card.number].join(" ").toLowerCase(),
  })), [items]);
  const sets = new Map(items.filter(x => !era || x.set.era === era).map(x => [x.set.id, x.set.name]));
  const visible = index.filter(({item:x, text, rarity:r}) => {
    if (tab === "Wishlist" && !wanted(x) || tab === "Missing" && count(x) ||
        tab === "Listed" && !listed(x) || tab === "Unlisted" && listed(x)) return false;
    return (!rarity || r === rarity) && (!era || x.set.era === era) && (!setId || x.set.id === setId)
      && (!duplicates || count(x) > 1) && text.includes(term);
  });
  const rank = x => picking ? (wanted(x) ? 0 : count(x) ? 2 : 1) : count(x) > 1 ? 0 : 1;
  visible.sort((a,b) => {
    if (sort === "name") return byNumber.compare(a.name, b.name);
    if (sort === "number") return byNumber.compare(a.item.card.number, b.item.card.number);
    return rank(a.item) - rank(b.item);
  });
  const changed = !!(sort || rarity || era || setId || duplicates);
  function select(label, field, defaultLabel, options) {
    return <label>{label}
      <select value={filters[field] || ""} onChange={e => setFilters({...filters,
        ...(field === "era" ? {setId:""} : {}), [field]:e.target.value})}>
        <option value="">{defaultLabel}</option>
        {options.map(([value,text]) => <option key={value} value={value}>{text}</option>)}
      </select></label>;
  }
  return <>
    {tabs.length > 0 && <div className="tr-filters">{tabs.map(s =>
      <button key={s} aria-pressed={tab === s} onClick={() => setTab(s)}>{s}</button>)}</div>}
    <div className="tr-search">
      <input type="search" value={search} aria-label="Search trade cards" placeholder="Search card, set or number" onChange={e => setSearch(e.target.value)}/>
      <button type="button" className={"tr-icon" + (changed ? " tr-filtered" : "")} aria-label="Filter and sort"
        aria-expanded={open} onClick={() => setOpen(!open)}><Icon name="filters"/></button>
    </div>
    {open && <div className="tr-options">
      {select("Rarity","rarity","All rarities",unique(index.map(x => x.rarity)).map(s => [s,s]))}
      {select("Era","era","All eras",unique(items.map(x => x.set.era)).map(s => [s,s]))}
      {select("Set","setId","All sets",[...sets].sort((a,b) => byNumber.compare(a[1],b[1])))}
      {select("Sort by","sort",picking ? "Wishlist first" : "Duplicates first",[["name","Name"],["number","Card number"]])}
      {!picking && <label className="tr-check"><input type="checkbox" checked={!!duplicates}
        onChange={e => setFilters({...filters,duplicates:e.target.checked})}/>Duplicates only</label>}
      <button type="button" className="tr-back" onClick={() => {setFilters({});setSearch("");setTab("All");}}>Reset</button>
    </div>}
    <div className="tr-grid">{visible.slice(0,limit).map(({item}) => renderCard(item, "", 0, mode))}</div>
    {!visible.length && <p>{!items.length && mode === "mine" ? "Open a pack to start your collection." :
      !items.length && mode === "give" ? "Mark a card for trade first." : "No matching trade cards."}</p>}
    {visible.length > limit && <button className="secondary-action" onClick={() => setLimit(limit + 18)}>Show more</button>}
  </>;
}
