import test from "node:test";
import assert from "node:assert/strict";
import { getCompactCourseSelectorLabel } from "./courseSelectorLabel.js";

test("shows the Spanish flag and course level in the collapsed book selector", () => {
  assert.equal(getCompactCourseSelectorLabel("A1"), "🇪🇸 A1");
});

test("shows the selected book level without repeating its title", () => {
  assert.equal(getCompactCourseSelectorLabel("A2"), "🇪🇸 A2");
});
