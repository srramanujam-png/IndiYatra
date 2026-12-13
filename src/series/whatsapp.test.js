import { describe, it, expect } from "vitest";
import { whatsappMessageUrl, luckyDrawText, LUCKY_DRAW_NUMBER } from "./whatsapp";

describe("lucky draw WhatsApp link", () => {
  it("adds the quiz number to the message", () => {
    expect(luckyDrawText("Join the draw", 3)).toBe("Join the draw (Quiz 3)");
    expect(luckyDrawText("Join the draw", undefined)).toBe("Join the draw");
  });
  it("opens a chat with the Indian number and the typed message", () => {
    const url = whatsappMessageUrl(LUCKY_DRAW_NUMBER, "Join the draw (Quiz 3)");
    expect(url).toBe("https://wa.me/919867508821?text=Join%20the%20draw%20(Quiz%203)");
  });
  it("gives no link without a number", () => {
    expect(whatsappMessageUrl("", "x")).toBe("");
  });
});
