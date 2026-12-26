// The site actions the agents can call. agent-manifest.json loads this file through
// actions.module. never_heard_report is registered by never-heard.js, not here.
import { shopFacts } from "./shop-facts.js";

export function registerActions(actions) {
  actions.register({
    name: "get_shop_facts",
    description: "Read everything Little Oven Pizza has published: address, phone, opening hours, orders, the menu with prices, diets and allergens, and lines the owner added later. Call it before answering any question. It changes nothing.",
    effect: "read",
    inputSchema: { type: "object", properties: {}, additionalProperties: false },
    execute: () => shopFacts(),
  });
}
