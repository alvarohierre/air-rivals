import test from "node:test";
import assert from "node:assert/strict";
import { createHmac, webcrypto } from "node:crypto";
import { verifyStripeSignature, validatedPayment, paymentsRoute } from "../server/payments.js";
globalThis.crypto ??= webcrypto;
const now=1800000000, secret="whsec_example", raw='{"test":true}';
const sig=createHmac("sha256",secret).update(now+"."+raw).digest("hex");
test("signature rejects tampering and stale events",async()=>{
  assert.equal(await verifyStripeSignature(raw,"t="+now+",v1="+sig,secret,now),true);
  assert.equal(await verifyStripeSignature(raw+" ","t="+now+",v1="+sig,secret,now),false);
  assert.equal(await verifyStripeSignature(raw,"t="+now+",v1="+sig,secret,now+301),false);
});
test("only paid matching packages are credited",()=>{
  const s={id:"cs_test_abc",mode:"payment",payment_status:"paid",currency:"eur",amount_total:99,livemode:false,
    metadata:{app:"air-rivals",user_id:"00000000-0000-0000-0000-000000000001",sku:"crystals_50"}};
  assert.equal(validatedPayment(s,"test").p_amount,99);
  for(const change of [{amount_total:1},{payment_status:"unpaid"},{livemode:true},{currency:"usd"},{metadata:{...s.metadata,sku:"unknown"}}])
    assert.equal(validatedPayment({...s,...change},"test"),null);
});
test("checkout is disabled without configuration",async()=>{
  const r=await paymentsRoute(new Request("https://example.com/api/payments/checkout",{method:"POST",headers:{Origin:"https://airrivals.minalva.es"}}),{});
  assert.equal(r.status,503);
});
