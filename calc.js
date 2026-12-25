// 자동 생성 파일 — 대시보드(life-road-dashboard.jsx)의 계산 부분을 그대로 복사했습니다. 직접 고치지 마세요.
const num = (v) => (v === "" || v == null ? 0 : Number(v));
const uid = () => Math.random().toString(36).slice(2, 9);
const qEndDate = (y, q) => { const m = q * 3; const dd = new Date(y, m, 0).getDate(); return `${y}-${String(m).padStart(2, "0")}-${dd}`; };

/* ------------------------------ 분기 기록 -------------------------------- */
// (start, end] 기간의 순매수와 배당 (원화). 달러 거래는 거래일 환율로 환산
function flowsBetween(txns, start, end, fx) {
  let netFlow = 0, div = 0;
  (txns || []).forEach((t) => {
    if (t.opening || !(t.date > start && t.date <= end)) return;
    const conv = t.currency === "USD" ? (num(t.fxRate) > 0 ? num(t.fxRate) : fx) : 1;
    if (t.type === "buy") netFlow += (num(t.shares) * num(t.price) + num(t.fee)) * conv;
    else if (t.type === "sell") netFlow -= (num(t.shares) * num(t.price) - num(t.fee)) * conv;
    else if (t.type === "dividend") div += (num(t.price) - num(t.fee)) * conv;
  });
  return { netFlow, div };
}
const prevQuarterRow = (iv, Y, Q) => [...(iv || [])].sort((a, b) => b.year - a.year || b.q - a.q)
  .find((x) => Number(x.year) < Y || (Number(x.year) === Y && Number(x.q) < Q));
// 연간 수익률 = 손익 합 ÷ (작년말 평가액 + 시간가중 순입금)
function yearReturn(iv, quarterly, Y) {
  const gain = quarterly.filter((x) => Number(x.year) === Y).reduce((s, x) => s + num(x.returnAmt), 0);
  const prevYE = iv.find((x) => Number(x.year) === Y - 1 && Number(x.q) === 4);
  const rows = iv.filter((x) => Number(x.year) === Y).sort((a, b) => a.q - b.q);
  let weighted = 0, prevP = prevYE ? num(prevYE.principal) : (rows[0] ? num(rows[0].principal) : 0);
  rows.forEach((r) => { weighted += (num(r.principal) - prevP) * ((4 - Number(r.q) + 0.5) / 4); prevP = num(r.principal); });
  const denom = (prevYE ? num(prevYE.value) : 0) + weighted;
  return { gain: Math.round(gain), pct: denom > 0 ? Math.round((gain / denom) * 1000) / 10 : 0 };
}
// 그 분기 기록이 어느 날짜까지의 거래를 담고 있는지: 마지막 접속일, 없으면 분기말
const closedOn = (row) => row.asOf || qEndDate(Number(row.year), Number(row.q));
// 직전 분기의 마지막 접속 뒤에야 들어온 그 분기 날짜의 거래 (예: 12/30 낮에 접속, 밤에 미국 주식 매수)
// 이미 확정된 지난 분기는 고치지 않고 이번 분기의 순입금·배당으로 넘김 — 넘기지 않으면 매수액이 통째로 수익으로 잡힘
function lateFlows(d, prev, fx) {
  const pp = prev.nf == null ? null : prevQuarterRow(d.invSeries, Number(prev.year), Number(prev.q));
  if (!pp) return { netFlow: 0, div: 0 };
  const w = flowsBetween(d.transactions, closedOn(pp), closedOn(prev), fx);
  return { netFlow: w.netFlow - num(prev.nf), div: w.div - num(prev.dv) };
}
// 한 분기의 원금·평가액·손익을 기록에 반영. netWorth 가 null 이면 순자산은 건드리지 않음
function recordQuarter(d, { Y, Q, asOf, at, stockValue, netWorth, fx }) {
  const prev = prevQuarterRow(d.invSeries, Y, Q);
  if (!prev || num(prev.value) <= 0) return null;
  const own = flowsBetween(d.transactions, closedOn(prev), asOf, fx), late = lateFlows(d, prev, fx);
  const netFlow = own.netFlow + late.netFlow, div = own.div + late.div;
  const gain = stockValue - num(prev.value) - netFlow + div;
  const rp = Math.round((gain / num(prev.value)) * 1000) / 10;
  const principal = Math.round(num(prev.principal) + netFlow);
  const put = (rows, match, patch) => {
    const i = rows.findIndex(match);
    return i >= 0 ? rows.map((r, j) => (j === i ? { ...r, ...patch } : r)) : [...rows, { id: uid(), ...patch }];
  };
  const isQ = (x) => Number(x.year) === Y && Number(x.q) === Q;
  const invSeries = put(d.invSeries, isQ, { year: Y, q: Q, principal, value: Math.round(stockValue), auto: true, asOf, at: at || 0, nf: Math.round(own.netFlow), dv: Math.round(own.div), dt: Math.round(div) });
  const quarterly = put(d.quarterly, isQ, { year: Y, q: Q, returnPct: rp, returnAmt: Math.round(gain), auto: true, asOf, at: at || 0 });
  const yr = yearReturn(invSeries, quarterly, Y);
  const yp = { year: Y, returnPct: yr.pct, returnAmt: yr.gain, auto: true, asOf, at: at || 0 };
  if (netWorth != null) yp.netWorth = Math.round(netWorth);
  const yearly = put(d.yearly, (x) => Number(x.year) === Y, yp);
  return { invSeries, quarterly, yearly, principal, gain, rp };
}
// 기록이 빠진 지난 분기 목록
function missingQuarters(iv, Y, Q) {
  const rows = [...(iv || [])].sort((a, b) => a.year - b.year || a.q - b.q);
  if (!rows.length) return [];
  const have = new Set(rows.map((r) => `${r.year}-${r.q}`)), out = [];
  let y = Number(rows[0].year), q = Number(rows[0].q);
  while (y < Y || (y === Y && q < Q)) { if (!have.has(`${y}-${q}`)) out.push({ y, q }); q++; if (q > 4) { q = 1; y++; } }
  return out;
}

/* ------------------------------ position math ----------------------------- */
// 예수금 종목명
const KRW_CASH = "원화예수금";
const USD_CASH = "달러예수금";
// 예수금 전환일 — 이 날짜 이후 거래만 현금 잔고에 반영
const CASH_START = "2026-08-01";

// 거래를 날짜순으로. 같은 날 매도가 매수보다 먼저 기록돼 보유수량보다 많이 파는 것으로 보이면, 그날 매수를 먼저 계산
// (순서를 바꾸지 않으면 이미 판 수량이 보유로 남고 실현손익도 매도금액 전부로 잡힘)
function ledgerOrder(txns) {
  const sorted = [...(txns || [])].sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0)), have = {}, out = [];
  const key = (t) => t.accountId + "||" + t.name;
  const put = (t) => { if (t.type === "buy") have[key(t)] = (have[key(t)] || 0) + num(t.shares); else if (t.type === "sell") have[key(t)] = Math.max(0, (have[key(t)] || 0) - num(t.shares)); out.push(t); };
  for (let i = 0, j; i < sorted.length; i = j) {
    for (j = i; j < sorted.length && sorted[j].date === sorted[i].date;) j++;
    let wait = [];
    for (let k = i; k < j; k++) {
      const t = sorted[k];
      const short = t.type === "sell" && num(t.shares) > (have[key(t)] || 0) + 1e-9;
      if (short && sorted.slice(k + 1, j).some((u) => u.type === "buy" && key(u) === key(t))) { wait.push(t); continue; }
      put(t);
      if (t.type === "buy" && wait.length) wait = wait.filter((w) => { if (key(w) !== key(t) || num(w.shares) > have[key(w)] + 1e-9) return true; put(w); return false; });
    }
    wait.forEach(put);
  }
  return out;
}
// 이동평균법 — 거래내역에서 종목별 보유수량·평균단가·실현손익·배당 계산
function computePositions(txns, pricesByName, fx) {
  const sorted = ledgerOrder(txns);
  const g = {};
  for (const t of sorted) {
    if (t.name === KRW_CASH || t.name === USD_CASH) continue; // 예수금은 별도
    const key = t.accountId + "||" + t.name;
    if (!g[key]) g[key] = { accountId: t.accountId, name: t.name, currency: t.currency || "KRW", shares: 0, avgCost: 0, realized: 0, dividends: 0, invested: 0, costKRW: 0, realizedKRW: 0, dividendsKRW: 0 };
    const p = g[key]; if (t.type === "buy") p.currency = t.currency || p.currency; // 통화는 매수 기준 (배당·매도로 바뀌지 않게 — 앱과 동일)
    const qty = num(t.shares), price = num(t.price), fee = num(t.fee);
    const txFx = (t.currency === "USD") ? (num(t.fxRate) > 0 ? num(t.fxRate) : fx) : 1;
    if (t.type === "buy") {
      const add = qty * price + fee;
      p.avgCost = (p.avgCost * p.shares + add) / ((p.shares + qty) || 1);
      p.shares += qty; p.invested += add;
      p.costKRW += add * txFx;
    } else if (t.type === "sell") {
      const proceeds = qty * price - fee;
      p.realized += proceeds - p.avgCost * qty;
      const costPerKRW = p.shares > 0 ? p.costKRW / p.shares : 0;
      p.realizedKRW += (qty * price - fee) * txFx - costPerKRW * qty;
      p.costKRW -= costPerKRW * qty;
      p.shares = Math.max(0, p.shares - qty);
      if (p.shares <= 1e-9) { p.shares = 0; p.costKRW = 0; }
    } else if (t.type === "dividend") {
      p.dividends += price - fee;
      p.dividendsKRW += (price - fee) * txFx;
    }
  }
  return Object.values(g).map((p) => {
    let cp = num(pricesByName[p.name]);
    // 미국 국채는 자동시세 없음 → 항상 평단(달러)으로 평가 (서버가 원화 시세를 줘도 무시).
    // 그 외 USD 종목도 현재가 없으면 평단으로.
    if (p.name === "미국 국채" || (p.currency === "USD" && cp <= 0)) cp = p.avgCost;
    const conv = p.currency === "USD" ? fx : 1;
    const mv = p.shares * cp;
    const costKRW = p.costKRW > 0 ? p.costKRW : p.avgCost * p.shares * conv;
    const mvKRW = mv * conv;
    const unrealKRW = mvKRW - costKRW;
    return { ...p, currentPrice: cp, marketValue: mv, unrealized: unrealKRW / (conv || 1),
      mvKRW, unrealizedKRW: unrealKRW,
      realizedKRW: p.realizedKRW !== 0 ? p.realizedKRW : p.realized * conv,
      dividendsKRW: p.dividendsKRW,   // 거래마다 제 통화로 환산한 합계 (세금만 있어 음수여도 그대로)
      investedKRW: costKRW, conv };
  });
}

// 예수금 잔고 — 앱 Calc.cashPositions와 동일 규칙 (자동환전)
function computeCash(txns, fx, override) {
  // 국내 상장 = 원화 예수금 결제. 그 외 종목(TLT·VOO·미국 국채 등) = 달러 예수금 결제.
  const DOMESTIC = new Set(["S&P500", "KOSPI", "MMF", "S&P500 & 10 BOND", "우리사주", "BANK", KRW_CASH, USD_CASH]);
  const usdSettled = (t) => (t.currency || "KRW") === "USD" || (t.name && !DOMESTIC.has(t.name));
  const sorted = [...txns].sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
  const krw = {}, usd = {};
  const kAdd = (a, v) => { krw[a] = (krw[a] || 0) + v; };
  const uAdd = (a, v) => { usd[a] = (usd[a] || 0) + v; };
  for (const t of sorted) {
    if (t.date < CASH_START) continue; // 전환일 이전 거래 제외
    const isCash = t.name === KRW_CASH || t.name === USD_CASH;
    const usdTxn = (t.currency || "KRW") === "USD";
    const settleUsd = usdSettled(t);
    const dayFx = num(t.fxRate) > 0 ? num(t.fxRate) : fx;  // 그날 환율
    const qty = num(t.shares), price = num(t.price), fee = num(t.fee);
    if (t.type === "buy" && !isCash) {
      const gross = qty * price + fee;
      if (usdTxn) {
        // 달러 표시 매수: 달러 잔고 우선 → 부족분 원화 환전
        const have = usd[t.accountId] || 0;
        const useUsd = Math.min(have, gross);
        if (useUsd > 0) uAdd(t.accountId, -useUsd);
        const rest = gross - useUsd;
        if (rest > 0) kAdd(t.accountId, -(rest * fx));
      } else if (settleUsd) {
        // 원화로 입력된 미국 주식(TLT·VOO): 원화금액 ÷ 그날환율 → 달러예수금 차감
        uAdd(t.accountId, dayFx > 0 ? -(gross / dayFx) : 0);
      } else kAdd(t.accountId, -gross); // 국내 종목: 원화 예수금 차감
    } else if (t.type === "sell" && !isCash) {
      const net = qty * price - fee;
      if (usdTxn) uAdd(t.accountId, net);
      else if (settleUsd) uAdd(t.accountId, dayFx > 0 ? net / dayFx : 0);
      else kAdd(t.accountId, net);
    } else if (t.type === "dividend") {
      if (usdTxn) uAdd(t.accountId, price - fee);
      else if (settleUsd) uAdd(t.accountId, dayFx > 0 ? (price - fee) / dayFx : 0);
      else kAdd(t.accountId, price - fee);
    } else if (t.type === "deposit") {
      if (usdTxn) uAdd(t.accountId, price); else kAdd(t.accountId, price);
    } else if (t.type === "withdraw") {
      if (usdTxn) uAdd(t.accountId, -price); else kAdd(t.accountId, -price);
    }
  }
  // 토스에서 받아온 실제 예수금이 있으면, 그 계좌는 계산값 대신 실제값을 씁니다.
  if (override && override.accountId) {
    krw[override.accountId] = num(override.krw);
    usd[override.accountId] = num(override.usd);
  }
  const out = [];
  Object.entries(krw).forEach(([a, bal]) => { if (Math.abs(bal) >= 1) out.push({ accountId: a, name: KRW_CASH, currency: "KRW", shares: bal, balance: bal, mvKRW: bal, conv: 1 }); });
  Object.entries(usd).forEach(([a, bal]) => { if (Math.abs(bal) >= 0.01) out.push({ accountId: a, name: USD_CASH, currency: "USD", shares: bal, balance: bal, mvKRW: bal * fx, conv: fx }); });
  return out;
}
// 저장된 자료만으로 지금의 평가액·순자산 계산 (화면과 같은 규칙. 서버도 이 함수를 씀)
function valueOf(d) {
  const fx = num(d.profile.fx) || 1, quoted = d.quoted || {}, want = {}, px = {};
  d.transactions.forEach((t) => { if (t.name && t.type === "buy") want[t.name] = t.currency || "KRW"; });
  Object.keys(d.prices || {}).forEach((nm) => {
    const v = num(d.prices[nm]), have = (quoted.cur || {})[nm], w = want[nm];
    px[nm] = !have || !w || have === w ? v : w === "USD" ? v / fx : v * fx;
  });
  const pos = computePositions(d.transactions, px, fx);
  const cash = computeCash(d.transactions, fx, d.profile.tossCash).reduce((s, c) => s + c.mvKRW, 0);
  const stockValue = pos.reduce((s, p) => s + p.mvKRW, 0), invest = stockValue + cash;
  const val = (a) => (a.link && num(a.shares) > 0 ? Math.round(num(a.shares) * num((d.prices || {})[a.link])) : num(a.value));
  const other = (d.assets || []).reduce((s, a) => s + val(a), 0), re = (d.assets || []).filter((a) => a.category === "부동산").reduce((s, a) => s + val(a), 0);
  const debt = (d.debts || []).reduce((s, x) => s + num(x.balance), 0);
  return { fx, stockValue, invest, netWorth: other + invest - debt, noPrice: pos.some((p) => p.shares > 0 && !(p.currentPrice > 0)),
    mix: { 부동산: Math.round(re), 기타: Math.round(other - re), 부채: Math.round(debt), 투자: Math.round(invest) } };
}
// 접속 기록: 이번 분기·올해·오늘 줄을 지금 값으로 고쳐 씀. 분기가 바뀌면 지난 분기 줄은 더 건드리지 않으므로
// 마지막으로 접속한 날의 값이 그 분기(그 해)의 최종 실적으로 남음. 달라진 것이 없으면 null
function visitPatch(d, D, at) {
  const v = valueOf(d), Y = Number(D.slice(0, 4)), Q = Math.floor((Number(D.slice(5, 7)) - 1) / 3) + 1;
  if (!(v.stockValue > 0)) return null;
  const r = recordQuarter(d, { Y, Q, asOf: D, at, stockValue: v.stockValue, netWorth: v.netWorth, fx: v.fx });
  const daily = [...(d.daily || []).filter((x) => x.d !== D), { d: D, nw: Math.round(v.netWorth), inv: Math.round(v.invest) }].sort((a, b) => (a.d < b.d ? -1 : 1)).slice(-1100);
  const p = { daily, ...(r ? { quarterly: r.quarterly, invSeries: r.invSeries, yearly: r.yearly.map((x) => (Number(x.year) === Y ? { ...x, mix: v.mix } : x)) } : {}) };
  const flat = (o) => JSON.stringify(Object.keys(p).map((k) => (o[k] || []).map(({ at, id, ...x }) => Object.entries(x).sort((a, b) => (a[0] < b[0] ? -1 : 1)))));
  return flat(p) === flat(d) ? null : p;
}
// 서버 시세를 자료에 반영 (종목의 통화에 맞춰 저장). 받은 시세가 없으면 null
function applyQuotes(d, j, now) {
  const cur = {}, updates = {}, prev = {}, fx = num(j.fx) || num(d.profile.fx) || 1;
  d.transactions.forEach((t) => { if (t.name && t.type === "buy") cur[t.name] = t.currency || "KRW"; });
  const names = new Set([...d.transactions.map((t) => t.name).filter(Boolean), ...(d.assets || []).filter((a) => a.link).map((a) => a.link), ...Object.keys(d.prices || {})]);
  const unit = (nm, px) => (cur[nm] === "USD" ? px : Math.round((j.currency || {})[nm] === "USD" ? px * fx : px));
  Object.entries(j.quotes || {}).forEach(([nm, px]) => {
    if (!names.has(nm) || !(px > 0)) return;
    updates[nm] = unit(nm, px);
    const pv = num((j.prevQuotes || {})[nm]); if (pv > 0) prev[nm] = unit(nm, pv);
  });
  if (!Object.keys(updates).length) return null;
  return { ...d, profile: { ...d.profile, fx: j.fx ? Math.round(j.fx) : d.profile.fx }, prices: { ...d.prices, ...updates },
    quoted: { at: now, prev, day: { ...((d.quoted || {}).day || {}), ...(j.traded || {}) }, cur: { ...((d.quoted || {}).cur || {}), ...Object.fromEntries(Object.keys(updates).map((n) => [n, cur[n] || "KRW"])) } } };
}

export { ledgerOrder, computePositions, computeCash, recordQuarter, valueOf, visitPatch, applyQuotes };
