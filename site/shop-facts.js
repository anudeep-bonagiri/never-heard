// The sample shop's facts, in one place. The page shows them, the get_shop_facts action
// returns them, and the miss check reads the same words. Nothing is said twice.
// Sample shop from the organisers' Little Oven Pizza example. Not a real business.
export const FACTS = {
  name: "Little Oven Pizza",
  address: "9 Ropewalk, Marrow Point, a short walk up from Fish Quay",
  phone: "555-0188",
  hours: "Open Tuesday to Sunday, 12 pm to 9 pm. Closed on Mondays.",
  orders: "Pickup or delivery. Delivery is free.",
  pizzas: [
    { name: "Margherita", price: "$12.00", ingredients: "tomato sauce, mozzarella, fresh basil, olive oil", diet: "vegetarian", allergens: "wheat, milk" },
    { name: "Pepperoni", price: "$14.00", ingredients: "tomato sauce, mozzarella, pepperoni", diet: "contains meat", allergens: "wheat, milk" },
    { name: "Garden Veggie", price: "$13.50", ingredients: "gluten-free crust, tomato sauce, mozzarella, mushrooms, bell peppers, red onion", diet: "vegetarian, gluten-free", allergens: "milk" },
    { name: "Roasted Veg", price: "$13.00", ingredients: "tomato sauce, zucchini, bell peppers, mushrooms, olives, olive oil, no cheese", diet: "vegan, made without dairy", allergens: "wheat" },
  ],
  size: "All pizzas are 12 inches",
  kitchen: "All pizzas are prepared in a shared kitchen",
};

// Lines the owner added later. site.js fills this from the published rows and from this tab.
let ownerLines = [];
export function setOwnerLines(rows) { ownerLines = rows.map(({ topic, line }) => ({ topic, line })); }

/** What get_shop_facts returns: the facts, and every line the owner added. */
export function shopFacts() {
  return { ...structuredClone(FACTS), ownerAdded: ownerLines.map((row) => ({ ...row })) };
}

/**
 * The same facts as plain text, for the miss check: what a reader of the page would see. The
 * names the code gives its fields are left out, so "line" or "name" is not a published word.
 */
export function factsText() {
  const f = shopFacts();
  return [
    `${f.name}. Address: ${f.address}. Phone number: ${f.phone}. Hours: ${f.hours} Orders: ${f.orders}`,
    "Pizza menu:",
    ...f.pizzas.map((p) => `${p.name}, price ${p.price}, ingredients: ${p.ingredients}. Diet: ${p.diet}. Allergens: ${p.allergens}.`),
    `Size: ${f.size}. Kitchen: ${f.kitchen}.`,
    ...f.ownerAdded.map((row) => `${row.topic}: ${row.line}`),
  ].join("\n");
}
