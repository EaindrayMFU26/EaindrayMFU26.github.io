import { env, SELF } from "cloudflare:test";
import { expect, it } from "vite-plus/test";

const SITE = "https://eaindrayiscoding.com";
const UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0 Safari/537.36";

const beacon = (path: string, body: unknown, headers: Record<string, string> = {}) =>
	SELF.fetch(`https://stats.test${path}`, {
		method: "POST",
		body: JSON.stringify(body),
		headers: { Origin: SITE, "User-Agent": UA, "Content-Type": "text/plain", ...headers },
	});

const statsWith = (key: string) =>
	SELF.fetch("https://stats.test/stats?range=7d", { headers: { Origin: SITE, Authorization: `Bearer ${key}` } });

it("rejects a wrong admin key", async () => {
	const res = await statsWith("not-the-key");
	expect(res.status).toBe(401);
});

it("counts a visit with time, sections and a click, and ignores bots and other sites", async () => {
	const id = "test-view-0001";
	expect((await beacon("/v", { id, dv: "mobile", lg: "th", r: "www.linkedin.com", bl: "th-TH" })).status).toBe(204);
	expect((await beacon("/l", { id, s: 95, d: 0b101 })).status).toBe(204);
	expect((await beacon("/e", { id, n: "cv" })).status).toBe(204);
	expect((await beacon("/v", { id: "bot-view-0001" }, { "User-Agent": "Googlebot/2.1" })).status).toBe(204);
	expect((await beacon("/v", { id: "other-site-01" }, { Origin: "https://example.com" })).status).toBe(403);

	// Recording happens after the response; give it a moment.
	await new Promise((r) => setTimeout(r, 200));

	const res = await statsWith("local-test-key");
	expect(res.status).toBe(200);
	const data = (await res.json()) as {
		totals: { views: number; visitors: number; avgSecs: number };
		refs: { k: string }[];
		devices: { k: string }[];
		langs: { k: string }[];
		depth: { n: number; s0: number; s1: number; s2: number };
		events: { name: string; n: number }[];
		live: number;
	};
	expect(data.totals.views).toBe(1);
	expect(data.totals.visitors).toBe(1);
	expect(data.totals.avgSecs).toBe(95);
	expect(data.refs[0]?.k).toBe("LinkedIn");
	expect(data.devices[0]?.k).toBe("mobile");
	expect(data.langs[0]?.k).toBe("th");
	expect([data.depth.s0, data.depth.s1, data.depth.s2]).toEqual([1, 0, 1]);
	expect(data.events).toEqual([expect.objectContaining({ name: "cv", n: 1 })]);
	expect(data.live).toBe(1);
});

it("keeps markup and junk out of visitor-supplied fields", async () => {
	const id = "test-view-0002";
	const evil = "<img src=x onerror=alert(1)>";
	expect((await beacon("/v", { id, s: evil, r: "github.com", bl: evil })).status).toBe(204);
	expect((await beacon("/v", { id: "test-view-0003", r: "evil<script>.example" })).status).toBe(204);
	expect((await beacon("/e", { id, n: "cert", l: `${evil}Agentic AI` })).status).toBe(204);
	await new Promise((r) => setTimeout(r, 200));

	const res = await statsWith("local-test-key");
	const data = (await res.json()) as {
		refs: { k: string | null }[];
		events: { name: string; label: string | null }[];
		recent: { ref: string | null }[];
	};
	const text = JSON.stringify(data);
	expect(text).not.toContain("<");
	expect(text).not.toContain(">");
	// An invalid ?ref= falls back to the referrer; an invalid referrer counts as direct.
	expect(data.refs.map((r) => r.k)).toContain("GitHub");
	expect(data.refs.map((r) => r.k)).not.toContain("evil<script>.example");
	expect(data.events).toContainEqual(expect.objectContaining({ name: "cert", label: "img src=x onerror=alert(1)Agentic AI" }));
});

it("refuses an oversized beacon before reading it", async () => {
	const res = await beacon("/v", { id: "test-view-0004", pad: "x".repeat(5000) });
	expect(res.status).toBe(400);
});

it("limits how many beacons one network can send a minute", async () => {
	const headers = { "CF-Connecting-IP": "203.0.113.9" };
	const statuses: number[] = [];
	for (let i = 0; i < 70; i++) statuses.push((await beacon("/e", { id: "test-view-0005", n: "cv" }, headers)).status);
	expect(statuses.slice(0, 60).every((s) => s === 204)).toBe(true);
	expect(statuses.slice(60)).toContain(429);
	// Other paths have their own budget.
	expect((await beacon("/l", { id: "test-view-0005", s: 5, d: 1 }, headers)).status).toBe(204);
});

const statsFrom = (ip: string, key: string) =>
	SELF.fetch("https://stats.test/stats?range=7d", {
		headers: { Origin: SITE, Authorization: `Bearer ${key}`, "CF-Connecting-IP": ip },
	});

it("allows only 10 wrong keys per network, even when they are sent all at once", async () => {
	const codes = (await Promise.all(Array.from({ length: 25 }, () => statsFrom("198.51.100.7", "wrong-key")))).map((r) => r.status);
	expect(codes.filter((c) => c === 401).length).toBeLessThanOrEqual(10);
	expect(codes.filter((c) => c === 429).length).toBeGreaterThanOrEqual(15);
});

it("treats a whole IPv6 /64 as one network for the wrong-key limit", async () => {
	for (let i = 1; i <= 10; i++) expect((await statsFrom(`2001:db8:aa:bb::${i.toString(16)}`, "wrong-key")).status).toBe(401);
	expect((await statsFrom("2001:0db8:00aa:00bb:ffff:1:2:3", "wrong-key")).status).toBe(429);
	// The next /64 is somebody else.
	expect((await statsFrom("2001:db8:aa:bc::1", "wrong-key")).status).toBe(401);
});

it("does not count the right key against the limit, but a locked-out network stays locked", async () => {
	const ip = "198.51.100.8";
	for (let i = 0; i < 9; i++) expect((await statsFrom(ip, "wrong-key")).status).toBe(401);
	for (let i = 0; i < 5; i++) expect((await statsFrom(ip, "local-test-key")).status).toBe(200);
	expect((await statsFrom(ip, "wrong-key")).status).toBe(401);
	expect((await statsFrom(ip, "local-test-key")).status).toBe(429);
});

it("stores wrong-key networks only as salted hashes, in an indexed table", async () => {
	await statsFrom("198.51.100.9", "wrong-key");
	const unsalted = async (s: string) =>
		Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s))), (b) => b.toString(16).padStart(2, "0"))
			.join("")
			.slice(0, 16);
	const rows = (await env.DB.prepare("SELECT k FROM authfail").all<{ k: string }>()).results.map((r) => r.k);
	expect(rows.length).toBeGreaterThan(0);
	expect(rows).not.toContain(await unsalted("auth|198.51.100.9"));
	const indexes = await env.DB.prepare("SELECT name FROM sqlite_master WHERE type = 'index' AND tbl_name = 'authfail'").all();
	expect(indexes.results.length).toBeGreaterThan(0);
});

it("treats a whole IPv6 /64 as one network for the beacon limit", async () => {
	const statuses: number[] = [];
	for (let i = 1; i <= 70; i++) {
		statuses.push((await beacon("/e", { id: "test-view-0006", n: "cv" }, { "CF-Connecting-IP": `2001:db8:cc:dd::${i.toString(16)}` })).status);
	}
	expect(statuses.slice(60)).toContain(429);
});

it("tells browsers not to guess content types", async () => {
	expect((await SELF.fetch("https://stats.test/")).headers.get("X-Content-Type-Options")).toBe("nosniff");
});
