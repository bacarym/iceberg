import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { POST } from "./route";
import type { DiscoveryState } from "@/types";

const brief = "Au moins cinq pistes d'apps simples aux États-Unis ; concurrents acceptés si un angle reste accessible.";
const choosing: DiscoveryState = {
  stage: "choosing_sources",
  brief,
  recommendedSources: ["apify-reddit", "apify-tiktok", "tavily"],
  selectedSources: [],
  allowWebFallback: false,
};

function request(messages: Array<{ role: string; content: string }>, extra = {}) {
  return new NextRequest("http://localhost/api/chat", {
    method: "POST",
    body: JSON.stringify({ messages, phase: "ideation", ...extra }),
  });
}

describe("adaptive discovery routing", () => {
  const provider = vi.fn();
  beforeEach(() => {
    vi.stubEnv("OPENAI_API_KEY", "test-key");
    vi.stubGlobal("fetch", provider);
    provider.mockReset();
  });
  afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); });

  function reply(discovery: DiscoveryState = choosing, message = "Où veux-tu chercher ? Reddit, TikTok et le web seraient utiles.") {
    provider.mockResolvedValue(Response.json({
      status: "completed", output_text: JSON.stringify({ message, discovery }),
    }));
  }

  it("opens source choice for a clear first request without running research", async () => {
    reply();
    const res = await POST(request([{ role: "user", content: brief }]));
    const body = await res.json();
    expect(res.status).toBe(200);
    expect(body.message).toBe("Où veux-tu chercher ? Reddit, TikTok et le web seraient utiles.");
    expect(body.discovery).toEqual(choosing);
    expect(body.nextPhase).toBe("research");
    expect(provider).toHaveBeenCalledTimes(1);
    expect(provider.mock.calls[0][0]).toBe("https://api.openai.com/v1/responses");
    const payload = JSON.parse(provider.mock.calls[0][1].body);
    expect(payload.text.format.type).toBe("json_schema");
    expect(JSON.stringify(payload.input)).not.toContain("If message count < 3");
    expect(JSON.stringify(payload.input)).not.toContain("asked at least 2-3");
  });

  it("keeps an ambiguous request in clarification", async () => {
    const discovery: DiscoveryState = { ...choosing, stage: "clarifying", brief: "", recommendedSources: [] };
    reply(discovery, "Quel type de problème veux-tu explorer ?");
    const data = await (await POST(request([{ role: "user", content: "Aide-moi" }]))).json();
    expect(data.discovery.stage).toBe("clarifying");
    expect(data.nextPhase).toBeNull();
  });

  it("accepts explicit source choice while preserving the current scope", async () => {
    const ready: DiscoveryState = { ...choosing, stage: "ready", selectedSources: ["apify-reddit"] };
    reply(ready);
    const data = await (await POST(request([
      { role: "assistant", content: "Où chercher ?" },
      { role: "user", content: "Seulement Reddit, sans secours web." },
    ], { phase: "research", discovery: choosing }))).json();
    expect(data.discovery).toEqual(ready);
    expect(data.nextPhase).toBe("research");
  });

  it("never interprets a negative launch reply using a matching word", async () => {
    reply(choosing, "D'accord, ajuste les sources quand tu le souhaites.");
    const data = await (await POST(request([
      { role: "assistant", content: "Je suis prêt à lancer la recherche" },
      { role: "user", content: "Non, ne lance pas" },
    ]))).json();
    expect(data.discovery.stage).toBe("choosing_sources");
    expect(data.discovery.selectedSources).toEqual([]);
    // Entering the source picker is not permission to collect or generate a plan.
    expect(data.nextStep).toBe("choosing_sources");
  });

  it("rejects a ready decision without selected sources", async () => {
    reply({ ...choosing, stage: "ready" });
    const res = await POST(request([{ role: "user", content: brief }]));
    expect(res.status).toBe(502);
    expect((await res.json()).message).toBeUndefined();
  });
});
