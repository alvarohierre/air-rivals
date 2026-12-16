// Standalone fictional event exercise. No external services or persistent balances.
export function simulate(events) {
  const seen = new Set();
  let credits = 0;
  const results = [];
  for (const event of events) {
    if (!event || event.type !== "demo.completed" ||
        typeof event.id !== "string" || !/^demo-[a-z0-9-]{1,64}$/.test(event.id) ||
        ![50, 200, 500].includes(event.credits)) {
      results.push("invalid"); continue;
    }
    if (seen.has(event.id)) { results.push("duplicate"); continue; }
    seen.add(event.id);
    credits += event.credits;
    results.push("accepted");
  }
  return {credits, results, balanceChanged:false, realPayments:false};
}
export default {
  async fetch() {
    return Response.json(simulate([
      {type:"demo.completed",id:"demo-one",credits:50},
      {type:"demo.completed",id:"demo-one",credits:50},
      {type:"demo.completed",id:"demo-two",credits:999}
    ]));
  }
};
