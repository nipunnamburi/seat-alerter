import assert from "node:assert/strict";
import { test } from "node:test";
import { defaultSettings, parseStoredSettings, settingsSchema } from "./settings";

test("city provider switches are independent", () => {
  const settings = settingsSchema.parse({
    ...defaultSettings,
    cities: {
      hyderabad: { district: false, bookmyshow: true },
      bengaluru: { district: true, bookmyshow: false },
    },
  });
  assert.equal(settings.cities.hyderabad.district, false);
  assert.equal(settings.cities.hyderabad.bookmyshow, true);
  assert.equal(settings.cities.bengaluru.district, true);
  assert.equal(settings.cities.bengaluru.bookmyshow, false);
});
test("legacy settings preserve enabled providers and maintenance", () => {
  const settings = parseStoredSettings({
    district: true, bengaluru: false, bookmyshow: false,
    seatWatch: false, ott: true, maintenance: true, maintenanceMessage: "Intermission",
  });
  assert.deepEqual(settings.cities, defaultSettings.cities);
  assert.equal(settings.seatWatch, false);
  assert.equal(settings.maintenance, true);
});
test("legacy Bengaluru enablement maps to its providers", () => {
  const settings = parseStoredSettings({
    district: false, bengaluru: true, bookmyshow: true,
    seatWatch: true, ott: true, maintenance: false, maintenanceMessage: "Intermission",
  });
  assert.deepEqual(settings.cities.bengaluru, { district: false, bookmyshow: true });
});
