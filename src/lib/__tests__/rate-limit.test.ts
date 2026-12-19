import { describe, expect, it } from "vitest";
import { FixedWindowLimiter } from "../rate-limit";

function limiter(maxKeys = 100) {
  let now = 0;
  const l = new FixedWindowLimiter(1000, maxKeys, () => now);
  return { l, advance: (ms: number) => (now += ms) };
}

describe("FixedWindowLimiter", () => {
  it("allows up to the limit per window, then blocks", () => {
    const { l } = limiter();
    expect([1, 2, 3].map(() => l.hit("a", 2))).toEqual([true, true, false]);
    expect(l.hit("b", 2)).toBe(true); // keys are independent
  });

  it("starts a fresh window once the old one ends", () => {
    const { l, advance } = limiter();
    l.hit("a", 1);
    expect(l.hit("a", 1)).toBe(false);
    advance(1000);
    expect(l.hit("a", 1)).toBe(true);
  });

  it("prunes expired keys so memory does not grow", () => {
    const { l, advance } = limiter();
    for (let i = 0; i < 50; i++) l.hit(`k${i}`, 5);
    expect(l.size).toBe(50);
    advance(1000);
    l.hit("new", 5);
    expect(l.size).toBe(1);
  });

  it("caps the number of tracked keys, evicting the oldest", () => {
    const { l } = limiter(3);
    for (const k of ["a", "b", "c", "d"]) l.hit(k, 1);
    expect(l.size).toBe(3);
    expect(l.hit("a", 1)).toBe(true); // "a" was evicted, so it starts over
  });
});
