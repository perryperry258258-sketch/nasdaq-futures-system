// 美股（NYSE/Nasdaq）全天休市的國定假日清單。
//
// 用途：回踩策略的Reference Candle綁定「美股09:30 ET開盤」這個事件，國定假日當天
// 美股根本沒有開盤，不該被當成有效的交易日去找Reference Candle——這裡列出完整
// 日期，跟WEEKDAYS（週一到週五）檢查一起用。
//
// 資料來源：NYSE官方公告（ICE發布的2026-2028年假日行事曆；2027年於2026-12-11查證），只列「全天休市」的日子，不包含提前收盤的
// 日子（例如感恩節隔天、聖誕夜提前收盤到下午1點）——提前收盤當天09:30還是正常開盤，
// Reference Candle的60分鐘觀察窗口在提前收盤前就結束了，不影響判斷，不需要排除。
//
// 目前涵蓋2026、2027兩年。2027年12月前記得回來加2028年，不然過了2027年12月31日
// 之後，系統會誤判2028年的假日成有效交易日。
// 注意：2027-12-31（週五）NYSE照常開市（2028年元旦落在週六，不補休）。
export const US_MARKET_HOLIDAYS: Record<string, string> = {
  "2026-01-01": "元旦",
  "2026-01-19": "馬丁路德金紀念日",
  "2026-02-16": "華盛頓誕辰日",
  "2026-04-03": "耶穌受難日",
  "2026-05-25": "陣亡將士紀念日",
  "2026-06-19": "六月節",
  "2026-07-03": "獨立日", // 7/4是週六，提前到週五
  "2026-09-07": "勞動節",
  "2026-11-26": "感恩節",
  "2026-12-25": "聖誕節",
  "2027-01-01": "元旦",
  "2027-01-18": "馬丁路德金紀念日",
  "2027-02-15": "華盛頓誕辰日",
  "2027-03-26": "耶穌受難日",
  "2027-05-31": "陣亡將士紀念日",
  "2027-06-18": "六月節", // 6/19是週六，提前到週五
  "2027-07-05": "獨立日", // 7/4是週日，順延到週一
  "2027-09-06": "勞動節",
  "2027-11-25": "感恩節",
  "2027-12-24": "聖誕節", // 12/25是週六，提前到週五
};

function dateKey(year: number, month: number, day: number): string {
  return `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

export function isUsMarketHoliday(year: number, month: number, day: number): boolean {
  return dateKey(year, month, day) in US_MARKET_HOLIDAYS;
}

// 回傳假日名稱（例如「勞動節」），不是假日就回傳null。用在畫面顯示「XX休市」。
export function getUsMarketHolidayName(year: number, month: number, day: number): string | null {
  return US_MARKET_HOLIDAYS[dateKey(year, month, day)] ?? null;
}
