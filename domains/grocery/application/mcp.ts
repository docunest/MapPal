// Minimal MCP server (Streamable HTTP transport, JSON responses, no SSE):
// enough for Claude (custom connector) and ChatGPT (developer-mode connector)
// to read and change the same list the phones use. The token is in the URL
// (/api/grocery/mcp/<agent token>) because those connectors can't send custom
// headers. Each agent has its own token, issued and revoked in the app
// (infrastructure/agentTokens.ts).
import { serveMcp, textResult, type McpServerDef, type McpTool } from "@/lib/mcp/server";
import { tokenFrom } from "../infrastructure/auth";
import { agentFromToken } from "../infrastructure/agentTokens";
import { createFamilyLink, listFamilyLinks, revokeFamilyLink } from "./familyLinks";
import { addForAgent, finishForAgent, listForAgent, markForAgent, removeForAgent, searchCatalogForAgent, suggestForAgent } from "./agentActions";

const SERVER = { name: "grocery-list", title: "Family grocery list (Pirkiniai)", version: "1.0.0" };

const INSTRUCTIONS = `Shared family grocery list (Lithuanian names, English understood).
Groceries are bought on every supermarket trip; LONGTERM items (heater, tools, clothes) wait until there is a chance.
Use add_items with free text (any language; it is matched against the family catalog, unknown things are classified).
The list is grouped in supermarket aisle order. Items not bought stay on the list for the next trip.`;

const TOOLS: McpTool[] = [
  {
    name: "get_list",
    title: "Show the shopping list",
    description: "Current list grouped by supermarket section (aisle order), groceries and long-term separately. Shows what is already crossed out on the current trip.",
    inputSchema: { type: "object", properties: { include_bought: { type: "boolean", description: "Also list items already crossed out on the current trip (default true)" } } },
    annotations: { readOnlyHint: true },
  },
  {
    name: "add_items",
    title: "Add to the list",
    description: "Add things to buy. Pass free text exactly as the user said it (e.g. 'pieno, du kepalus duonos ir portable heater') — it is parsed, matched to the family catalog and classified. Or pass items[] with explicit names.",
    inputSchema: {
      type: "object",
      properties: {
        text: { type: "string", description: "Free text / dictation, any language" },
        items: {
          type: "array",
          items: { type: "object", properties: { name: { type: "string" }, qty: { type: "string" }, note: { type: "string" }, long_term: { type: "boolean" } }, required: ["name"] },
        },
        who: { type: "string", description: "Family member name to show as 'added by' (optional)" },
      },
    },
  },
  {
    name: "mark_bought",
    title: "Cross out / un-cross",
    description: "Mark items on the list as bought (crossed out) — or not bought again with bought=false. Items by name (any language) or id.",
    inputSchema: {
      type: "object",
      properties: { items: { type: "array", items: { type: "string" } }, bought: { type: "boolean" }, who: { type: "string" } },
      required: ["items"],
    },
  },
  {
    name: "remove_items",
    title: "Remove from the list",
    description: "Take items off the list (not needed any more). By name or id.",
    inputSchema: { type: "object", properties: { items: { type: "array", items: { type: "string" } } }, required: ["items"] },
    annotations: { destructiveHint: true },
  },
  {
    name: "finish_shopping",
    title: "Finish the shopping trip",
    description: "End the current trip: crossed-out items go to history (they teach the 'usually buy' suggestions); everything not bought stays on the list.",
    inputSchema: { type: "object", properties: { who: { type: "string" } } },
  },
  {
    name: "suggest_items",
    title: "What do we usually need?",
    description: "Shortlist of products the family is probably due to buy (from their own purchase rhythm), not yet on the list. use_ai=true asks DeepSeek to refine it.",
    inputSchema: { type: "object", properties: { use_ai: { type: "boolean" } } },
    annotations: { readOnlyHint: true },
  },
  {
    name: "search_catalog",
    title: "Search the family catalog",
    description: "Find known products (names, aliases, section) — e.g. to check how the family calls something.",
    inputSchema: { type: "object", properties: { query: { type: "string" } }, required: ["query"] },
    annotations: { readOnlyHint: true },
  },
  {
    name: "create_family_link",
    title: "Create a family link",
    description: "Make a new link that opens the grocery list on a phone (/grocery?t=…), e.g. when the owner lost theirs. Give it a name (whose phone). The full link is shown only now; it can be revoked later.",
    inputSchema: { type: "object", properties: { name: { type: "string", description: "Whose device, e.g. 'owner iPhone'" } } },
  },
  {
    name: "list_family_links",
    title: "List family links",
    description: "Issued family links (names, dates, revoked or not; no secrets).",
    inputSchema: { type: "object", properties: {} },
    annotations: { readOnlyHint: true },
  },
  {
    name: "revoke_family_link",
    title: "Revoke a family link",
    description: "Stop a family link from working, by id (from list_family_links).",
    inputSchema: { type: "object", properties: { id: { type: "string" } }, required: ["id"] },
    annotations: { destructiveHint: true },
  },
];

type Json = Record<string, unknown>;

const text = textResult;

async function callTool(name: string, args: Json, agent: string, origin: string) {
  const who = typeof args.who === "string" && args.who.trim() ? args.who.trim().slice(0, 40) : agent;
  switch (name) {
    case "get_list": {
      const r = await listForAgent(args.include_bought !== false);
      const lines: string[] = [`${r.toBuy} to buy${r.trip ? `, shopping trip in progress since ${r.trip.startedAt}` : ""}.`];
      let section = "";
      let longTerm = false;
      for (const it of r.items) {
        if (it.longTerm && !longTerm) {
          longTerm = true;
          section = "";
          lines.push("## Long-term (buy when possible)");
        }
        if (it.section !== section) {
          section = it.section;
          lines.push(`${it.sectionLt} / ${it.section}`);
        }
        lines.push(`- [${it.bought ? "x" : " "}] ${it.name}${it.qty ? ` × ${it.qty}` : ""}${it.note ? ` (${it.note})` : ""}  {id:${it.id}}`);
      }
      return text(r.items.length ? lines.join("\n") : "The list is empty.", r);
    }
    case "add_items": {
      const r = await addForAgent(args, who, "mcp");
      const lines = [
        ...r.added.map((a) => `added: ${a.name}${a.qty ? ` × ${a.qty}` : ""}${a.newProduct ? " (new product)" : ""}`),
        ...r.alreadyOnList.map((a) => `already on list: ${a.name}${a.qty ? ` × ${a.qty}` : ""}`),
      ];
      if (r.removed) lines.push(`removed ${r.removed}`);
      return text(`${lines.join("\n") || "Nothing recognised."}\n(parsed: ${r.parsedBy})`, r);
    }
    case "mark_bought": {
      const bought = args.bought !== false;
      const r = await markForAgent(args.items, bought, who);
      return text(`${bought ? "crossed out" : "back to buy"}: ${r.done.map((e) => e.name).join(", ") || "nothing"}${r.notOnList.length ? `\nnot on the list: ${r.notOnList.join(", ")}` : ""}`, r);
    }
    case "remove_items": {
      const r = await removeForAgent(args.items, who);
      return text(`removed: ${r.removed.map((e) => e.name).join(", ") || "nothing"}${r.notOnList.length ? `\nnot on the list: ${r.notOnList.join(", ")}` : ""}`, r);
    }
    case "finish_shopping": {
      const r = await finishForAgent(who);
      return text(`Trip finished: ${r.bought} bought. ${r.stayOnList} groceries stay on the list for next time, ${r.longTerm} long-term.`, r);
    }
    case "suggest_items": {
      const r = await suggestForAgent(args.use_ai === true);
      return text((r.items.map((i) => `- ${i.name} (${i.reason})`).join("\n") || "Nothing due right now.") + (r.tips.length ? `\n${r.tips.join("\n")}` : ""), r);
    }
    case "search_catalog": {
      const r = await searchCatalogForAgent(String(args.query ?? ""));
      return text(r.products.map((p) => `- ${p.name}${p.nameEn ? ` / ${p.nameEn}` : ""} — ${p.section}${p.aliases.length ? ` (also: ${p.aliases.join(", ")})` : ""}`).join("\n") || "No match.", r);
    }
    case "create_family_link": {
      const r = await createFamilyLink(typeof args.name === "string" ? args.name : undefined, agent, origin);
      return text(`Family link "${r.link.name}" (id ${r.link.id}):\n${r.url}\nShown only now. Open it on the phone, then Add to Home Screen.`, r);
    }
    case "list_family_links": {
      const links = await listFamilyLinks();
      return text(links.map((l) => `- ${l.name} {id:${l.id}} created ${l.createdAt} by ${l.createdBy ?? "?"}${l.revokedAt ? ` REVOKED ${l.revokedAt}` : ""}${l.lastUsedAt ? `, last used ${l.lastUsedAt}` : ""}`).join("\n") || "No issued links (only the original family link).", { links });
    }
    case "revoke_family_link": {
      const l = await revokeFamilyLink(String(args.id ?? ""));
      return text(l ? `Revoked "${l.name}".` : "No such link.", { link: l }, !l);
    }
  }
  return text(`Unknown tool ${name}`, undefined, true);
}


const SERVER_DEF: Omit<McpServerDef<string>, "call"> = { info: SERVER, instructions: INSTRUCTIONS, tools: TOOLS };

export async function mcpHandler(req: Request, pathToken?: string): Promise<Response> {
  // Agent tokens only (one per agent, revocable alone) — not the family token.
  const origin = new URL(req.url).origin;
  const def: McpServerDef<string> = { ...SERVER_DEF, call: (name, args, agent) => callTool(name, args, agent, origin) };
  return serveMcp(req, def, await agentFromToken(pathToken ?? tokenFrom(req)));
}
