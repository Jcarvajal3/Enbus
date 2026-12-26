import { chromium } from "playwright";
import { cleanVenezuelanPhone, detectMeetingType, extractCity, type MeetingType, type PhoneType } from "./phone";

export interface ScrapedLead {
  company: string;
  category: string;
  phone_raw: string;
  phone_clean: string;
  phone_type: PhoneType;
  address: string;
  city: string;
  website: string;
  rating: string;
  meeting_type: MeetingType;
}

export async function scrapeGoogleMaps(
  query: string,
  limit: number = 20
): Promise<ScrapedLead[]> {
  const safeLimit = Math.min(Math.max(Number(limit) || 20, 1), 100);
  const browser = await chromium.launch({
    headless: true,
    args: ["--no-sandbox", "--disable-setuid-sandbox", "--lang=es-VE"],
  });

  try {
    const context = await browser.newContext({
      locale: "es-VE",
      viewport: { width: 1366, height: 900 },
      userAgent:
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
    });

    const page = await context.newPage();
    const searchUrl = `https://www.google.com/maps/search/${encodeURIComponent(query)}?hl=es`;
    await page.goto(searchUrl, { waitUntil: "domcontentloaded", timeout: 45000 });

    // Aceptar consentimiento de cookies si aparece
    try {
      const acceptBtn = page.locator(
        'button:has-text("Aceptar todo"), button:has-text("Accept all")'
      );
      if ((await acceptBtn.count()) > 0) {
        await acceptBtn.first().click({ timeout: 3000 });
        await page.waitForTimeout(1500);
      }
    } catch {
      // Sin banner de cookies
    }

    // Esperar a que cargue el feed de resultados o una ficha directa
    await page.waitForTimeout(2500);

    const feedLocator = page.locator('div[role="feed"]');
    const placeUrls = new Set<string>();

    if ((await feedLocator.count()) > 0) {
      let stagnantRounds = 0;
      let prevCount = 0;

      for (let round = 0; round < 25 && placeUrls.size < safeLimit; round++) {
        const hrefs = await page.evaluate(() => {
          const links = Array.from(
            document.querySelectorAll('a[href*="/maps/place/"]')
          ) as HTMLAnchorElement[];
          return links.map((a) => a.href).filter(Boolean);
        });

        for (const h of hrefs) {
          placeUrls.add(h);
          if (placeUrls.size >= safeLimit) break;
        }

        if (placeUrls.size >= safeLimit) break;

        if (placeUrls.size === prevCount) {
          stagnantRounds++;
          if (stagnantRounds >= 3) break;
        } else {
          stagnantRounds = 0;
          prevCount = placeUrls.size;
        }

        await page.evaluate(() => {
          const feed = document.querySelector('div[role="feed"]');
          if (feed) feed.scrollTop = feed.scrollHeight;
        });
        await page.waitForTimeout(1400);
      }
    } else if (page.url().includes("/maps/place/")) {
      placeUrls.add(page.url());
    }

    const results: ScrapedLead[] = [];
    const urlsList = Array.from(placeUrls).slice(0, safeLimit);

    for (const url of urlsList) {
      try {
        await page.goto(url, { waitUntil: "domcontentloaded", timeout: 25000 });
        await page.waitForTimeout(1100);

        const data = await page.evaluate(() => {
          const nameEl = document.querySelector("h1.DUwDvf, h1");
          const company = nameEl?.textContent?.trim() || "";

          const catEl = document.querySelector('button[jsaction*="category"]');
          const category = catEl?.textContent?.trim() || "";

          const phoneBtn = document.querySelector(
            'button[data-item-id^="phone:tel:"], a[href^="tel:"]'
          );
          let phoneRaw = "";
          if (phoneBtn) {
            const dataId = phoneBtn.getAttribute("data-item-id") || "";
            if (dataId.startsWith("phone:tel:")) {
              phoneRaw = dataId.replace("phone:tel:", "").trim();
            } else {
              phoneRaw = phoneBtn.textContent?.trim() || "";
            }
          }

          const addrBtn = document.querySelector('button[data-item-id="address"]');
          const address =
            addrBtn?.getAttribute("aria-label")?.replace(/^Dirección:\s*/i, "").trim() ||
            addrBtn?.textContent?.trim() ||
            "";

          const webLink = document.querySelector(
            'a[data-item-id="authority"]'
          ) as HTMLAnchorElement | null;
          const website = webLink?.href || "";

          const ratingEl = document.querySelector('div.F7nice span[aria-hidden="true"]');
          const rating = ratingEl?.textContent?.trim() || "";

          return { company, category, phoneRaw, address, website, rating };
        });

        if (!data.company) continue;

        const cleaned = cleanVenezuelanPhone(data.phoneRaw);
        const city = extractCity(data.address, `${query} ${data.company}`);
        const meetingType = detectMeetingType(data.address, city);

        results.push({
          company: data.company,
          category: data.category || "Transporte / Turismo",
          phone_raw: data.phoneRaw,
          phone_clean: cleaned.normalized,
          phone_type: cleaned.type,
          address: data.address,
          city,
          website: data.website,
          rating: data.rating,
          meeting_type: meetingType,
        });
      } catch {
        // Ignorar ficha individual si falla timeout
      }
    }

    return results;
  } finally {
    await browser.close();
  }
}
