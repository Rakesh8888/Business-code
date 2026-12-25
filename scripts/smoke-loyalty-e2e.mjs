import { appendFileSync } from "node:fs";
const baseValue=process.env.TEST_BASE_URL;
const ownerCookie=process.env.TEST_OWNER_COOKIE||"";
const bootstrapSecret=process.env.TEST_AUTH_BOOTSTRAP_SECRET||"";
const githubEnv=process.env.GITHUB_ENV||"";
if(!baseValue||!ownerCookie||bootstrapSecret.length<32||!githubEnv){console.error("Set TEST_BASE_URL, TEST_OWNER_COOKIE, TEST_AUTH_BOOTSTRAP_SECRET and GITHUB_ENV.");process.exit(2);}
const base=new URL(baseValue);
if(base.protocol!=="https:"||base.hostname!=="siva-billing-erp-test.sivaramtotti.workers.dev")throw new Error("Safety stop: loyalty E2E only runs on the dedicated Test Worker.");
async function req(path,cookie,method="GET",body){
 const target=new URL(path,base);
 if(method==="GET"&&(target.pathname==="/api/admin/features"||target.pathname==="/api/loyalty"))target.searchParams.set("_fresh",crypto.randomUUID());
 const r=await fetch(target,{method,redirect:"manual",cache:"no-store",headers:{accept:"application/json",cookie,origin:base.origin,...(body===undefined?{}:{"content-type":"application/json"})},...(body===undefined?{}:{body:JSON.stringify(body)}),signal:AbortSignal.timeout(20000)});
 const data=await r.json().catch(()=>({}));
 return {status:r.status,data};
}
function expect(r,status,label){if(r.status!==status)throw new Error(label+" expected HTTP "+status+", received "+r.status+": "+String(r.data?.error||"request failed").slice(0,250));}
function assert(ok,message){if(!ok)throw new Error(message);}
async function bootstrapManager(){
 const response=await fetch(new URL("/api/test-auth/bootstrap",base),{method:"POST",redirect:"manual",headers:{accept:"application/json","content-type":"application/json",authorization:"Bearer "+bootstrapSecret},body:JSON.stringify({role:"manager",email:"ci-manager@siva-test.invalid"}),signal:AbortSignal.timeout(15000)});
 const data=await response.json().catch(()=>({}));
 const cookie=(response.headers.get("set-cookie")||"").split(";")[0];
 if(response.status!==200||data.success!==true||!cookie.startsWith("siva_erp_session="))throw new Error("Could not create a fresh isolated Manager session for loyalty E2E (HTTP "+response.status+").");
 const identity=await req("/api/auth/me",cookie);expect(identity,200,"Fresh Manager session");assert(identity.data.user?.role==="manager","Fresh loyalty session is not Manager.");
 console.log("::add-mask::"+cookie);
 appendFileSync(githubEnv,"TEST_MANAGER_COOKIE="+cookie+"\\n",{mode:0o600});
 return cookie;
}
const managerCookie=await bootstrapManager();
const owner=await req("/api/auth/me",ownerCookie);expect(owner,200,"Owner session");assert(owner.data.user?.role==="owner","Owner session required.");
const manager=await req("/api/auth/me",managerCookie);expect(manager,200,"Manager session");assert(manager.data.user?.role==="manager","Manager session required.");
const settingsBefore=await req("/api/admin/loyalty/settings",ownerCookie);expect(settingsBefore,200,"Read original loyalty settings");
const featureBefore=await req("/api/admin/features",ownerCookie);expect(featureBefore,200,"Read original module flags");
const loyaltyFeature=(featureBefore.data.features||[]).find(x=>x.key==="loyalty");assert(loyaltyFeature,"Loyalty feature flag missing.");
const previous=settingsBefore.data.settings;
let featureChanged=false;
try{
 const cashierDenied=await req("/api/admin/loyalty/settings",process.env.TEST_CASHIER_COOKIE||"");
 assert([401,403].includes(cashierDenied.status),"Cashier must not read Owner/Admin loyalty settings (HTTP "+cashierDenied.status+").");
 const enable=await req("/api/admin/features",ownerCookie,"PATCH",{featureKey:"loyalty",enabled:true});expect(enable,200,"Enable loyalty for isolated TEST tenant");featureChanged=true;
 const enabledFeatures=await req("/api/admin/features",ownerCookie);expect(enabledFeatures,200,"Verify loyalty feature after enabling");
 const enabledLoyalty=(enabledFeatures.data.features||[]).find(x=>x.key==="loyalty");
 assert(enabledLoyalty?.enabled===true,"Loyalty feature did not remain enabled after save: "+JSON.stringify(enabledLoyalty||null));
 console.log("PASS loyalty module enabled; planAllowed="+String(enabledLoyalty.planAllowed));
 const noSlabs=await req("/api/admin/loyalty/settings",ownerCookie,"PATCH",{stampsRequired:2,rewardDescription:"CI-only loyalty reward",tiers:[]});expect(noSlabs,200,"Save empty Owner slab configuration");
 const suffix=Date.now().toString(36);
 const customerResult=await req("/api/customers",managerCookie,"POST",{name:"CI Loyalty "+suffix});expect(customerResult,201,"Create isolated loyalty customer");
 const customerId=String(customerResult.data.customer?.id||"");assert(customerId,"Customer ID missing.");
 const noSlabProduct=await req("/api/products",managerCookie,"POST",{name:"CI Loyalty no-slab "+suffix,sellingPrice:100000,purchasePrice:0,stock:5,taxRate:0,unit:"pcs"});expect(noSlabProduct,201,"Create no-slab test product");
 const noSlabSale=await req("/api/sales",managerCookie,"POST",{items:[{productId:String(noSlabProduct.data.product?.id||""),quantity:1}],customerId,paymentStatus:"paid",paymentMethod:"card",notes:"Automated TEST no-slab loyalty check"});expect(noSlabSale,201,"Create fully paid bill with no configured slabs");
 assert(noSlabSale.data.loyalty && Number(noSlabSale.data.loyalty.stamps)===0,
  "No configured slabs must award zero stamps, even for a high-value bill. Feature="+JSON.stringify(enabledLoyalty)+", response="+JSON.stringify(noSlabSale.data).slice(0,1200));
 const save=await req("/api/admin/loyalty/settings",ownerCookie,"PATCH",{stampsRequired:2,rewardDescription:"CI-only loyalty reward",tiers:[{minimumPurchaseAmount:1000,stampsAwarded:1},{minimumPurchaseAmount:10000,stampsAwarded:2},{minimumPurchaseAmount:50000,stampsAwarded:3}]});expect(save,200,"Save custom purchase slabs");
 const deniedPatch=await req("/api/admin/loyalty/settings",process.env.TEST_CASHIER_COOKIE||"","PATCH",{stampsRequired:2,tiers:[{minimumPurchaseAmount:1,stampsAwarded:1}]});
 assert([401,403].includes(deniedPatch.status),"Cashier must not change loyalty settings (HTTP "+deniedPatch.status+").");
 const amounts=[499,1000,9999,10000,50000];
 const expected=[0,1,1,2,3];
 const saleIds=[];
 const productIds=[];
 for(let i=0;i<amounts.length;i++){
  const product=await req("/api/products",managerCookie,"POST",{name:"CI Loyalty "+suffix+" "+amounts[i],sellingPrice:amounts[i],purchasePrice:0,stock:5,taxRate:0,unit:"pcs"});
  expect(product,201,"Create loyalty test product ₹"+amounts[i]);
  const productId=String(product.data.product?.id||"");assert(productId,"Product ID missing.");
  productIds.push(productId);
  const sale=await req("/api/sales",managerCookie,"POST",{items:[{productId,quantity:1}],customerId,paymentStatus:"paid",paymentMethod:"card",notes:"Automated TEST loyalty slab E2E"});
  expect(sale,201,"Create fully paid ₹"+amounts[i]+" test bill");
  assert(Number(sale.data.loyalty?.stamps??-1)===expected[i],"Wrong stamps for ₹"+amounts[i]+": expected "+expected[i]+", got "+String(sale.data.loyalty?.stamps));
  saleIds.push(String(sale.data.sale?.id||""));assert(saleIds[i],"Sale ID missing.");
  console.log("PASS purchase slab ₹"+amounts[i]+" => "+expected[i]+" stamps");
 }
 const loyalty=await req("/api/loyalty?customerId="+encodeURIComponent(customerId),managerCookie);expect(loyalty,200,"Read customer loyalty card history");
 const cards=loyalty.data.cards||[];
 assert(cards.length===4,"Seven stamps at two per card should create four cards; got "+cards.length);
 assert(cards.filter(c=>c.status==="completed"&&Number(c.stamp_count)===2).length===3,"Expected three completed cards before cancellation.");
 assert(cards.filter(c=>c.status==="active"&&Number(c.stamp_count)===1).length===1,"Expected one active card with one stamp before cancellation.");
 const cancelled=await req("/api/sales/"+encodeURIComponent(saleIds[4])+"/cancel",ownerCookie,"POST",{reason:"Automated loyalty stamp reversal test"});
 expect(cancelled,200,"Cancel ₹50,000 loyalty test bill");
 const afterCancel=await req("/api/loyalty?customerId="+encodeURIComponent(customerId),managerCookie);expect(afterCancel,200,"Read loyalty cards after cancellation");
 const afterCards=afterCancel.data.cards||[];
 const totalAfter=afterCards.reduce((sum,c)=>sum+Number(c.stamp_count||0),0);
 assert(totalAfter===4,"Cancellation must reverse all three stamps; expected four remaining, got "+totalAfter);
 assert(afterCards.every(c=>c.status!=="completed"||Number(c.stamp_count)===2),"Card completion state inconsistent after reversal.");
 console.log("PASS excess-stamp card rollover and cancellation reversal");
 const partial=await req("/api/sales",managerCookie,"POST",{items:[{productId:productIds[1],quantity:1}],customerId,paymentStatus:"partial",amountPaid:100,paymentMethod:"card",notes:"Automated TEST partial-payment loyalty check"});
 expect(partial,201,"Create partially paid loyalty test bill");
 assert(Number(partial.data.loyalty?.stamps??0)===0,"Partially paid bill must not earn loyalty stamps.");
 console.log("PASS partial payment earns zero stamps");
}finally{
 await req("/api/admin/loyalty/settings",ownerCookie,"PATCH",{stampsRequired:Number(previous.stampsRequired||10),rewardDescription:String(previous.rewardDescription||""),tiers:(previous.tiers||[])});
 if(featureChanged||loyaltyFeature.enabled!==true)await req("/api/admin/features",ownerCookie,"PATCH",{featureKey:"loyalty",enabled:loyaltyFeature.enabled===true});
}
console.log("Loyalty E2E passed.");
