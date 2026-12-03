import { afterEach, describe, expect, it, vi } from "vitest";
import {
  getWebsiteConversationAttachmentDownload,
  listWebsiteConversations,
  syncResendInboxMessages,
} from "@/lib/user-api";

function jsonResponse(payload: unknown, status = 200): Response {
  return {
    ok: status >= 200 && status < 300,
    status,
    json: async () => payload,
  } as Response;
}

afterEach(() => vi.unstubAllGlobals());

describe("communications API client", () => {
  it("requests only the selected inbox when a mailbox filter is active", async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      jsonResponse({ items: [], page: 1, limit: 50, total: 0 }),
    );
    vi.stubGlobal("fetch", fetchMock);

    await listWebsiteConversations({ inbox: "orders", page: 1 });

    expect(fetchMock.mock.calls[0][0]).toContain(
      "/website-communications/messages?inbox=orders&page=1",
    );
  });

  it("requests attachment downloads through the authenticated ERP API", async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      jsonResponse({ url: "https://files.example.test/private", expiresInSeconds: 120 }),
    );
    vi.stubGlobal("fetch", fetchMock);

    await expect(
      getWebsiteConversationAttachmentDownload("conv/1", "msg 2", "att/3"),
    ).resolves.toEqual({
      url: "https://files.example.test/private",
      expiresInSeconds: 120,
    });
    expect(fetchMock.mock.calls[0][0]).toContain(
      "/messages/conv%2F1/msg%202/attachments/att%2F3/download",
    );
  });

  it("requests a provider sync for the selected inbox", async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      jsonResponse({
        sync: { inboxes: [{ inbox: "orders", threads: 2 }], threadCount: 2, messageCount: 5 },
      }),
    );
    vi.stubGlobal("fetch", fetchMock);

    await syncResendInboxMessages("orders");

    expect(fetchMock.mock.calls[0][0]).toContain("/website-communications/messages/sync");
    expect(JSON.parse(fetchMock.mock.calls[0][1].body)).toEqual({ inbox: "orders" });
    expect(fetchMock.mock.calls[0][1].method).toBe("POST");
  });
});
