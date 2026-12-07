import { afterEach, describe, expect, it, vi } from "vitest";
import { emptyCompanyProfile } from "@/lib/erp";
import { getCompanyProfile, updateCompanyProfile } from "@/lib/user-api";

function jsonResponse(payload: unknown): Response {
  return {
    ok: true,
    status: 200,
    json: async () => payload,
  } as Response;
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("company profile API", () => {
  it("fills missing social links in the profile response", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        jsonResponse({ profile: { legalName: "Sourdough Bakery" } }),
      ),
    );

    await expect(getCompanyProfile()).resolves.toMatchObject({
      profile: {
        legalName: "Sourdough Bakery",
        socialLinks: emptyCompanyProfile.socialLinks,
        mobileMoneyPayments: emptyCompanyProfile.mobileMoneyPayments,
      },
    });
  });

  it("normalizes the profile returned after an update", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        jsonResponse({ profile: { legalName: "Sourdough Bakery" } }),
      ),
    );

    await expect(
      updateCompanyProfile(emptyCompanyProfile),
    ).resolves.toMatchObject({
      profile: {
        legalName: "Sourdough Bakery",
        socialLinks: emptyCompanyProfile.socialLinks,
        mobileMoneyPayments: emptyCompanyProfile.mobileMoneyPayments,
      },
    });
  });
});
