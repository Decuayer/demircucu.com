// @vitest-environment node
import { describe, expect, it, vi } from "vitest";
import type { RecipientPreferences as Prefs } from "./preferences";
vi.mock("@/lib/prisma", () => ({ prisma: {} }));
const { isDelivered, minutesUntilQuietEnds } = await import("./preferences");
const { CHANNELS, EVENTS, EVENT_TYPES } = await import("./catalog");

const empty = (): Prefs => ({ events: new Map(), sections: new Map(), channels: new Map() });
const settings = {
  enabled: true,
  emailMode: "INSTANT" as const,
  quietStartMin: null,
  quietEndMin: null,
  timeZone: "Europe/Istanbul",
};

describe("preference resolution, for every event and channel", () => {
  for (const type of EVENT_TYPES) {
    for (const channel of CHANNELS) {
      it(`${type} on ${channel}`, () => {
        const fallback = EVENTS[type].defaultChannels.includes(channel);
        // No stored choice: the catalog default.
        expect(isDelivered(empty(), type, channel)).toBe(fallback);
        // The event's own choice wins over the default.
        const own = empty();
        own.events.set(`${type}:${channel}`, !fallback);
        expect(isDelivered(own, type, channel)).toBe(!fallback);
        // A section switched off silences it, whatever the event choice.
        const section = empty();
        section.events.set(`${type}:${channel}`, true);
        section.sections.set(EVENTS[type].section, false);
        expect(isDelivered(section, type, channel)).toBe(false);
        // A channel switched off silences it too.
        const off = empty();
        off.events.set(`${type}:${channel}`, true);
        off.channels.set(channel, { ...settings, enabled: false });
        expect(isDelivered(off, type, channel)).toBe(false);
      });
    }
  }
});

describe("quiet hours", () => {
  const at = (iso: string) => new Date(iso);
  it("handles windows across midnight in the recipient's time zone", () => {
    const night = { ...settings, quietStartMin: 22 * 60, quietEndMin: 7 * 60 };
    // 23:30 in Istanbul (20:30 UTC): 7 h 30 min to go.
    expect(minutesUntilQuietEnds(night, at("2026-12-05T20:30:00Z"))).toBe(450);
    // 06:00 in Istanbul: one hour to go.
    expect(minutesUntilQuietEnds(night, at("2026-12-05T03:00:00Z"))).toBe(60);
    // 12:00 in Istanbul: outside.
    expect(minutesUntilQuietEnds(night, at("2026-12-05T09:00:00Z"))).toBe(0);
  });

  it("handles same-day windows and no window", () => {
    const lunch = { ...settings, quietStartMin: 12 * 60, quietEndMin: 13 * 60 };
    expect(minutesUntilQuietEnds(lunch, at("2026-12-05T09:30:00Z"))).toBe(30);
    expect(minutesUntilQuietEnds(settings, at("2026-12-05T09:30:00Z"))).toBe(0);
  });
});
