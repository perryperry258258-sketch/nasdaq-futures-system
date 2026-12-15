// 會影響價格的總經事件行事曆——FOMC利率決策、CPI、非農就業報告。
// 這些日期是政府機關（Fed、BLS）提前公布好的官方排程，不是預測，查證來源：
// - FOMC：federalreserve.gov 官方會議行事曆
// - CPI：BLS 官方發布排程
// - 非農（NFP）：BLS Employment Situation 排程，通常是每月第一個星期五，
//   但2026年因為政府關門、假日等原因調整過好幾次。2026年11月那一筆（已過去）
//   是照「第一個星期五」慣例推算，標記為「預期」；其餘都是BLS官方排程。
//
// 時間全部存UTC，已依美東時間換算：日光節約時間（EDT，UTC-4）、標準時間（EST，UTC-5）。
// 2026年切換日是11/1；2027年是3/14切到EDT、11/7換回EST。
// 2027年資料於2026-12-11對照官方頁面查證（federalreserve.gov、bls.gov排程），
// 全部是官方已公布日期。FOMC 2027-10-26/27是「貨幣政策策略會議」，聯準會頁面這樣標示，
// 不一定有利率決策，所以沒列進來。這份資料到2027年底，2027年12月前記得更新2028年。

export interface EconomicEvent {
  id: string;
  name: string;
  category: "FOMC" | "CPI" | "NFP";
  utcTime: string; // ISO 8601
  confirmed: boolean; // false代表是照慣例推算，不是官方已公布確認的日期
  note: string;
}

export const ECONOMIC_EVENTS: EconomicEvent[] = [
  {
    id: "cpi-2026-09",
    name: "CPI 消費者物價指數（8月數據）",
    category: "CPI",
    utcTime: "2026-09-11T12:30:00Z",
    confirmed: true,
    note: "BLS官方排程，8:30 AM ET",
  },
  {
    id: "fomc-2026-09",
    name: "FOMC 利率決策",
    category: "FOMC",
    utcTime: "2026-09-16T18:00:00Z",
    confirmed: true,
    note: "聯準會官方會議行事曆，2:00 PM ET，會議為9/15-16兩天",
  },
  {
    id: "nfp-2026-10",
    name: "非農就業報告（9月數據）",
    category: "NFP",
    utcTime: "2026-10-02T12:30:00Z",
    confirmed: true,
    note: "BLS官方排程，8:30 AM ET",
  },
  {
    id: "cpi-2026-10",
    name: "CPI 消費者物價指數（9月數據）",
    category: "CPI",
    utcTime: "2026-10-14T12:30:00Z",
    confirmed: true,
    note: "BLS官方排程，8:30 AM ET",
  },
  {
    id: "fomc-2026-10",
    name: "FOMC 利率決策",
    category: "FOMC",
    utcTime: "2026-10-28T18:00:00Z",
    confirmed: true,
    note: "聯準會官方會議行事曆，2:00 PM ET，會議為10/27-28兩天",
  },
  {
    id: "nfp-2026-11",
    name: "非農就業報告（10月數據）",
    category: "NFP",
    utcTime: "2026-11-06T13:30:00Z",
    confirmed: false,
    note: "照「每月第一個星期五」慣例推算，BLS尚未正式公布確認，2026年已多次因故調整過排程",
  },
  {
    id: "cpi-2026-11",
    name: "CPI 消費者物價指數（10月數據）",
    category: "CPI",
    utcTime: "2026-11-10T13:30:00Z",
    confirmed: true,
    note: "BLS官方排程，8:30 AM ET（11月起換回標準時間EST）",
  },
  {
    id: "nfp-2026-12",
    name: "非農就業報告（11月數據）",
    category: "NFP",
    utcTime: "2026-12-04T13:30:00Z",
    confirmed: true,
    note: "BLS官方排程，8:30 AM ET",
  },
  {
    id: "fomc-2026-12",
    name: "FOMC 利率決策",
    category: "FOMC",
    utcTime: "2026-12-09T19:00:00Z",
    confirmed: true,
    note: "聯準會官方會議行事曆，2:00 PM ET，會議為12/8-9兩天",
  },
  {
    id: "cpi-2026-12",
    name: "CPI 消費者物價指數（11月數據）",
    category: "CPI",
    utcTime: "2026-12-10T13:30:00Z",
    confirmed: true,
    note: "BLS官方排程，8:30 AM ET",
  },

  // ===== 2027年 =====
  {
    id: "nfp-2027-01",
    name: "非農就業報告（12月數據）",
    category: "NFP",
    utcTime: "2027-01-08T13:30:00Z",
    confirmed: true,
    note: "BLS官方排程，8:30 AM ET",
  },
  {
    id: "cpi-2027-01",
    name: "CPI 消費者物價指數（12月數據）",
    category: "CPI",
    utcTime: "2027-01-13T13:30:00Z",
    confirmed: true,
    note: "BLS官方排程，8:30 AM ET",
  },
  {
    id: "fomc-2027-01",
    name: "FOMC 利率決策",
    category: "FOMC",
    utcTime: "2027-01-27T19:00:00Z",
    confirmed: true,
    note: "聯準會官方會議行事曆，2:00 PM ET，會議為1/26-27兩天",
  },
  {
    id: "nfp-2027-02",
    name: "非農就業報告（1月數據）",
    category: "NFP",
    utcTime: "2027-02-05T13:30:00Z",
    confirmed: true,
    note: "BLS官方排程，8:30 AM ET",
  },
  {
    id: "cpi-2027-02",
    name: "CPI 消費者物價指數（1月數據）",
    category: "CPI",
    utcTime: "2027-02-11T13:30:00Z",
    confirmed: true,
    note: "BLS官方排程，8:30 AM ET",
  },
  {
    id: "nfp-2027-03",
    name: "非農就業報告（2月數據）",
    category: "NFP",
    utcTime: "2027-03-05T13:30:00Z",
    confirmed: true,
    note: "BLS官方排程，8:30 AM ET",
  },
  {
    id: "cpi-2027-03",
    name: "CPI 消費者物價指數（2月數據）",
    category: "CPI",
    utcTime: "2027-03-10T13:30:00Z",
    confirmed: true,
    note: "BLS官方排程，8:30 AM ET",
  },
  {
    id: "fomc-2027-03",
    name: "FOMC 利率決策",
    category: "FOMC",
    utcTime: "2027-03-17T18:00:00Z",
    confirmed: true,
    note: "聯準會官方會議行事曆，2:00 PM ET，會議為3/16-17兩天",
  },
  {
    id: "nfp-2027-04",
    name: "非農就業報告（3月數據）",
    category: "NFP",
    utcTime: "2027-04-02T12:30:00Z",
    confirmed: true,
    note: "BLS官方排程，8:30 AM ET",
  },
  {
    id: "cpi-2027-04",
    name: "CPI 消費者物價指數（3月數據）",
    category: "CPI",
    utcTime: "2027-04-13T12:30:00Z",
    confirmed: true,
    note: "BLS官方排程，8:30 AM ET",
  },
  {
    id: "fomc-2027-04",
    name: "FOMC 利率決策",
    category: "FOMC",
    utcTime: "2027-04-28T18:00:00Z",
    confirmed: true,
    note: "聯準會官方會議行事曆，2:00 PM ET，會議為4/27-28兩天",
  },
  {
    id: "nfp-2027-05",
    name: "非農就業報告（4月數據）",
    category: "NFP",
    utcTime: "2027-05-07T12:30:00Z",
    confirmed: true,
    note: "BLS官方排程，8:30 AM ET",
  },
  {
    id: "cpi-2027-05",
    name: "CPI 消費者物價指數（4月數據）",
    category: "CPI",
    utcTime: "2027-05-12T12:30:00Z",
    confirmed: true,
    note: "BLS官方排程，8:30 AM ET",
  },
  {
    id: "nfp-2027-06",
    name: "非農就業報告（5月數據）",
    category: "NFP",
    utcTime: "2027-06-04T12:30:00Z",
    confirmed: true,
    note: "BLS官方排程，8:30 AM ET",
  },
  {
    id: "fomc-2027-06",
    name: "FOMC 利率決策",
    category: "FOMC",
    utcTime: "2027-06-09T18:00:00Z",
    confirmed: true,
    note: "聯準會官方會議行事曆，2:00 PM ET，會議為6/8-9兩天",
  },
  {
    id: "cpi-2027-06",
    name: "CPI 消費者物價指數（5月數據）",
    category: "CPI",
    utcTime: "2027-06-10T12:30:00Z",
    confirmed: true,
    note: "BLS官方排程，8:30 AM ET",
  },
  {
    id: "nfp-2027-07",
    name: "非農就業報告（6月數據）",
    category: "NFP",
    utcTime: "2027-07-02T12:30:00Z",
    confirmed: true,
    note: "BLS官方排程，8:30 AM ET",
  },
  {
    id: "cpi-2027-07",
    name: "CPI 消費者物價指數（6月數據）",
    category: "CPI",
    utcTime: "2027-07-14T12:30:00Z",
    confirmed: true,
    note: "BLS官方排程，8:30 AM ET",
  },
  {
    id: "fomc-2027-07",
    name: "FOMC 利率決策",
    category: "FOMC",
    utcTime: "2027-07-28T18:00:00Z",
    confirmed: true,
    note: "聯準會官方會議行事曆，2:00 PM ET，會議為7/27-28兩天",
  },
  {
    id: "nfp-2027-08",
    name: "非農就業報告（7月數據）",
    category: "NFP",
    utcTime: "2027-08-06T12:30:00Z",
    confirmed: true,
    note: "BLS官方排程，8:30 AM ET",
  },
  {
    id: "cpi-2027-08",
    name: "CPI 消費者物價指數（7月數據）",
    category: "CPI",
    utcTime: "2027-08-11T12:30:00Z",
    confirmed: true,
    note: "BLS官方排程，8:30 AM ET",
  },
  {
    id: "nfp-2027-09",
    name: "非農就業報告（8月數據）",
    category: "NFP",
    utcTime: "2027-09-03T12:30:00Z",
    confirmed: true,
    note: "BLS官方排程，8:30 AM ET",
  },
  {
    id: "cpi-2027-09",
    name: "CPI 消費者物價指數（8月數據）",
    category: "CPI",
    utcTime: "2027-09-14T12:30:00Z",
    confirmed: true,
    note: "BLS官方排程，8:30 AM ET",
  },
  {
    id: "fomc-2027-09",
    name: "FOMC 利率決策",
    category: "FOMC",
    utcTime: "2027-09-15T18:00:00Z",
    confirmed: true,
    note: "聯準會官方會議行事曆，2:00 PM ET，會議為9/14-15兩天",
  },
  {
    id: "nfp-2027-10",
    name: "非農就業報告（9月數據）",
    category: "NFP",
    utcTime: "2027-10-08T12:30:00Z",
    confirmed: true,
    note: "BLS官方排程，8:30 AM ET",
  },
  {
    id: "cpi-2027-10",
    name: "CPI 消費者物價指數（9月數據）",
    category: "CPI",
    utcTime: "2027-10-14T12:30:00Z",
    confirmed: true,
    note: "BLS官方排程，8:30 AM ET",
  },
  {
    id: "nfp-2027-11",
    name: "非農就業報告（10月數據）",
    category: "NFP",
    utcTime: "2027-11-05T12:30:00Z",
    confirmed: true,
    note: "BLS官方排程，8:30 AM ET",
  },
  {
    id: "cpi-2027-11",
    name: "CPI 消費者物價指數（10月數據）",
    category: "CPI",
    utcTime: "2027-11-10T13:30:00Z",
    confirmed: true,
    note: "BLS官方排程，8:30 AM ET",
  },
  {
    id: "fomc-2027-11",
    name: "FOMC 利率決策",
    category: "FOMC",
    utcTime: "2027-11-17T19:00:00Z",
    confirmed: true,
    note: "聯準會官方會議行事曆，2:00 PM ET，會議為11/16-17兩天",
  },
  {
    id: "nfp-2027-12",
    name: "非農就業報告（11月數據）",
    category: "NFP",
    utcTime: "2027-12-03T13:30:00Z",
    confirmed: true,
    note: "BLS官方排程，8:30 AM ET",
  },
  {
    id: "cpi-2027-12",
    name: "CPI 消費者物價指數（11月數據）",
    category: "CPI",
    utcTime: "2027-12-10T13:30:00Z",
    confirmed: true,
    note: "BLS官方排程，8:30 AM ET",
  },
];

// 回傳「現在算起，未來withinHours小時內」+「過去1小時內剛發生」的事件，
// 依時間排序。剛發生的也一併顯示，因為公布後短時間內價格通常還在劇烈反應。
export function getUpcomingEvents(withinHours: number = 24): EconomicEvent[] {
  const now = Date.now();
  const cutoff = now + withinHours * 3600 * 1000;
  const past = now - 1 * 3600 * 1000;
  return ECONOMIC_EVENTS.filter((e) => {
    const t = new Date(e.utcTime).getTime();
    return t >= past && t <= cutoff;
  }).sort((a, b) => new Date(a.utcTime).getTime() - new Date(b.utcTime).getTime());
}
