import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { isUsMarketHoliday, US_MARKET_HOLIDAYS } from "./usMarketHolidays";

describe("US market holidays 2021-2027", () => {
  it("covers full-day NYSE closures across 2021-2027", () => {
    assert.equal(isUsMarketHoliday(2021, 1, 1), true);
    assert.equal(isUsMarketHoliday(2021, 6, 18), false); // Juneteenth not yet an NYSE holiday
    assert.equal(isUsMarketHoliday(2022, 1, 17), true);
    assert.equal(isUsMarketHoliday(2022, 6, 20), true);
    assert.equal(isUsMarketHoliday(2023, 1, 2), true);
    assert.equal(isUsMarketHoliday(2024, 3, 29), true);
    assert.equal(isUsMarketHoliday(2025, 1, 9), true); // Carter national day of mourning
    assert.equal(isUsMarketHoliday(2026, 7, 3), true);
    assert.equal(isUsMarketHoliday(2027, 12, 24), true);
    assert.equal(isUsMarketHoliday(2027, 12, 31), false);
  });

  it("lists holidays for every year from 2021 through 2027", () => {
    for (const year of [2021, 2022, 2023, 2024, 2025, 2026, 2027]) {
      const count = Object.keys(US_MARKET_HOLIDAYS).filter((d) => d.startsWith(String(year))).length;
      assert.ok(count >= 9, `${year} should have a full holiday list, got ${count}`);
    }
  });
});
