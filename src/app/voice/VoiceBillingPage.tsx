 "use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { GoogleGenAI, InteractionWebRTCTransport } from "@google/genai";

type Product = { id: string; name: string; sku: string; category?: string | null; unit: string; selling_price: number | string; tax_rate: number | string; stock: number | string };
type DraftLine = { product: Product; quantity: number };
type PendingDuplicate = { productId: string; productName: string; quantity: number };
type VoicePayload = { sessionId: string; businessName?: string; interactionId: string; authToken: string; maxSessionSeconds: number };

const money = (value: number) => Math.round((value + Number.EPSILON) * 100) / 100;
const normalize = (value: string) => value.toLocaleLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
const unitLabel = (unit: string) => ({ kg: "కిలోలు", g: "గ్రాములు", L: "లీటర్లు", ml: "మిల్లీలీటర్లు", pcs: "పీసులు", packet: "ప్యాకెట్లు", sachet: "సాచెట్లు", bottle: "బాటిళ్లు", box: "బాక్సులు" }[unit] || unit);

export default function VoiceBillingPage() {
  const [phase, setPhase] = useState("Disconnected");
  const [connected, setConnected] = useState(false);
  const [accessibilityMode, setAccessibilityMode] = useState<"voice-first" | "voice-visual">("voice-first");
  const [muted, setMuted] = useState(false);
  const [captions, setCaptions] = useState<string[]>([]);
  const [draft, setDraft] = useState<DraftLine[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [paymentStatus, setPaymentStatus] = useState("due");
  const [discountAmount, setDiscountAmount] = useState("0");
  const [partialAmount, setPartialAmount] = useState("0");
  const [paymentMethod, setPaymentMethod] = useState("upi");
  const [cashAmount, setCashAmount] = useState("0");
  const [upiAmount, setUpiAmount] = useState("0");
  const [cardAmount, setCardAmount] = useState("0");
  const [bankAmount, setBankAmount] = useState("0");
  const [otherAmount, setOtherAmount] = useState("0");
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [savedInvoice, setSavedInvoice] = useState("");
  const audioRef = useRef<HTMLAudioElement>(null);
  const sessionRef = useRef<any>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const draftRef = useRef<DraftLine[]>([]);
  const pendingDuplicateRef = useRef<PendingDuplicate | null>(null);
  const transcriptPartsRef = useRef<Map<string, { source: string; text: string }>>(new Map());
  const productsRef = useRef<Product[]>([]);
  const aliveRef = useRef(true);
  const sessionTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const finalizeBillRef = useRef<((confirmed: boolean) => Promise<{ success: boolean; invoice?: string; error?: string }>) | null>(null);
  const sessionRecordIdRef = useRef<string | null>(null);
  const draftIdempotencyKeyRef = useRef<string>(crypto.randomUUID());
  const finalizingRef = useRef(false);

  const updateDraft = useCallback((next: DraftLine[]) => {
    draftRef.current = next;
    if (next.length === 0) { pendingDuplicateRef.current = null; draftIdempotencyKeyRef.current = crypto.randomUUID(); setDiscountAmount("0"); setPaymentStatus("due"); setPaymentMethod("upi"); setPartialAmount("0"); setCashAmount("0"); setUpiAmount("0"); setCardAmount("0"); setBankAmount("0"); setOtherAmount("0"); }
    setDraft(next);
  }, []);

  const loadProducts = useCallback(async () => {
    const response = await fetch("/api/products", { cache: "no-store", credentials: "same-origin" });
    const payload = await response.json();
    if (!response.ok) throw new Error(payload.error || "Inventory could not be loaded.");
    const rows = (payload.products || []) as Product[];
    productsRef.current = rows;
    setProducts(rows);
    return rows;
  }, []);

  const matchProduct = useCallback((query: string, source: Product[]) => {
    const q = normalize(query);
    if (!q) return [];
    return source.filter(p => normalize(p.name).includes(q) || normalize(p.sku).includes(q) || normalize(String(p.category || "")).includes(q));
  }, []);

  const executeTool = useCallback(async (name: string, args: Record<string, unknown>) => {
    if (name === "search_inventory") {
      const rows = await loadProducts();
      const query = String(args.query || "");
      const matches = matchProduct(query, rows).slice(0, 12);
      return { matches: matches.map(p => ({ id: p.id, name: p.name, sku: p.sku, unit: p.unit, available_stock: Number(p.stock), selling_price: Number(p.selling_price), tax_rate_percent: Number(p.tax_rate) })), count: matches.length, note: "These are live branch inventory records. Never invent missing stock or price." };
    }
    if (name === "resolve_duplicate_addition") {
      const pending = pendingDuplicateRef.current;
      if (!pending) return { success: false, message: "There is no pending duplicate item to confirm." };
      pendingDuplicateRef.current = null;
      if (args.confirm !== true) return { success: true, added: false, cancelled: true, product: pending.productName, message: "The repeated item was not added." };
      const product = productsRef.current.find(row => row.id === pending.productId);
      const existing = draftRef.current.find(line => line.product.id === pending.productId);
      if (!product || !existing) return { success: false, message: "The original draft item is no longer available. Please check the bill and try again." };
      const nextQuantity = existing.quantity + pending.quantity;
      if (nextQuantity > Number(product.stock)) return { success: false, message: "Insufficient branch stock for the additional quantity.", product: product.name, available_stock: Number(product.stock), requested_quantity: nextQuantity };
      const next = draftRef.current.map(line => line.product.id === product.id ? { ...line, quantity: nextQuantity } : line);
      updateDraft(next);
      return { success: true, added: true, product: product.name, quantity: nextQuantity, unit: product.unit, unit_price: Number(product.selling_price), tax_rate_percent: Number(product.tax_rate), line_total_including_tax: money(nextQuantity * Number(product.selling_price) * (1 + Number(product.tax_rate) / 100)), draft_item_count: next.length };
    }
    if (name === "add_item_to_draft" || name === "change_draft_quantity" || name === "remove_draft_item") {
      const rows = productsRef.current.length ? productsRef.current : await loadProducts();
      const query = String(args.product_query || "");
      const candidates = matchProduct(query, rows);
      if (candidates.length !== 1) return { success: false, clarification_required: true, matches: candidates.slice(0, 8).map(p => ({ name: p.name, sku: p.sku, stock: Number(p.stock), unit: p.unit })), message: candidates.length ? "Several products match. Ask the user to choose the exact brand or product." : "No matching active product found. Search inventory again." };
      const product = candidates[0];
      const current = draftRef.current;
      if (name === "remove_draft_item") {
        const next = current.filter(line => line.product.id !== product.id);
        updateDraft(next);
        return { success: true, removed: product.name, draft_item_count: next.length };
      }
      const quantity = Number(args.quantity);
      if (!Number.isFinite(quantity) || quantity < 0 || quantity > 100000) return { success: false, message: "Quantity is invalid." };
      if (name === "change_draft_quantity" && quantity === 0) {
        updateDraft(current.filter(line => line.product.id !== product.id));
        return { success: true, removed: product.name };
      }
      if (quantity <= 0) return { success: false, message: "Quantity must be greater than zero." };
      const existing = current.find(line => line.product.id === product.id);
      if (name === "add_item_to_draft" && existing) {
        pendingDuplicateRef.current = { productId: product.id, productName: product.name, quantity };
        return { success: false, confirmation_required: true, product: product.name, already_in_bill_quantity: existing.quantity, requested_additional_quantity: quantity, unit: product.unit, message: "This exact product is already in the current bill. Ask the cashier whether to add another quantity. Do not add it until the cashier explicitly confirms." };
      }
      const nextQuantity = quantity;
      if (nextQuantity > Number(product.stock)) return { success: false, message: "Insufficient branch stock.", product: product.name, available_stock: Number(product.stock), requested_quantity: nextQuantity };
      const next = existing
        ? current.map(line => line.product.id === product.id ? { ...line, quantity: nextQuantity } : line)
        : [...current, { product, quantity: nextQuantity }];
      updateDraft(next);
      return { success: true, product: product.name, quantity: nextQuantity, unit: product.unit, unit_price: Number(product.selling_price), tax_rate_percent: Number(product.tax_rate), line_total_including_tax: money(nextQuantity * Number(product.selling_price) * (1 + Number(product.tax_rate) / 100)), draft_item_count: next.length };
    }
    if (name === "set_bill_discount") {
      const amount = Number(args.amount);
      const gross = money(draftRef.current.reduce((sum,line)=>sum+line.quantity*Number(line.product.selling_price)*(1+Number(line.product.tax_rate)/100),0));
      if (!Number.isFinite(amount) || amount < 0 || amount > gross) return { success:false, message:"Discount amount must be between zero and the current bill total." };
      setDiscountAmount(String(amount));
      return { success:true, discount_amount:amount, revised_total:money(gross-amount), note:"The ERP server enforces the logged-in user's discount permission and policy when saving." };
    }
    if (name === "set_payment_plan") {
      const method = String(args.payment_method || "");
      const amountPaid = Number(args.amount_paid);
      const breakdown = Array.isArray(args.payment_breakdown) ? args.payment_breakdown as Array<{method:string;amount:number}> : [];
      if (!["cash","upi","card","bank","other","split"].includes(method) || !Number.isFinite(amountPaid) || amountPaid < 0) return { success:false, message:"Invalid payment plan." };
      if (method === "split" && (!breakdown.length || breakdown.some(x => !["cash","upi","card","bank","other"].includes(String(x.method)) || !Number.isFinite(Number(x.amount)) || Number(x.amount) <= 0))) return { success:false, message:"Split payment details are incomplete." };
      const received = money(breakdown.reduce((sum,x)=>sum+Number(x.amount),0));
      if (method === "split" && Math.abs(received-amountPaid)>0.009) return { success:false, message:"Split payment components must equal the received amount." };
      const totalNow = money(Math.max(0,draftRef.current.reduce((sum,line)=>sum+line.quantity*Number(line.product.selling_price)*(1+Number(line.product.tax_rate)/100),0)-Number(discountAmount||0)));
      if (amountPaid > totalNow) return { success:false, message:"Received amount cannot exceed the current bill total." };
      setPaymentMethod(method); setPartialAmount(String(amountPaid));
      setCashAmount(String(breakdown.find(x=>x.method==="cash")?.amount || 0));
      setUpiAmount(String(breakdown.find(x=>x.method==="upi")?.amount || 0));
      setCardAmount(String(breakdown.find(x=>x.method==="card")?.amount || 0));
      setBankAmount(String(breakdown.find(x=>x.method==="bank")?.amount || 0));
      setOtherAmount(String(breakdown.find(x=>x.method==="other")?.amount || 0));
      setPaymentStatus(amountPaid <= 0 ? "due" : amountPaid >= totalNow ? "paid" : "partial");
      return { success:true, payment_method:method, amount_received:amountPaid, balance_due:money(totalNow-amountPaid), payment_breakdown:breakdown };
    }
    if (name === "finalize_received_bill") {
      if (args.payment_received !== true) return { success:false, message:"The operator has not explicitly attested to receiving the payment." };
      if (!draftRef.current.length) return { success:false, message:"There are no bill items to save." };
      const finalize = finalizeBillRef.current;
      if (!finalize) return { success:false, message:"Bill finalization is not ready. Please try again." };
      return await finalize(true);
    }
    if (name === "get_draft_total") {
      const lines = draftRef.current.map(line => ({ product: line.product.name, quantity: line.quantity, unit: line.product.unit, unit_price: Number(line.product.selling_price), tax_rate_percent: Number(line.product.tax_rate), line_total: money(line.quantity * Number(line.product.selling_price) * (1 + Number(line.product.tax_rate) / 100)) }));
      const gross = money(lines.reduce((sum, line) => sum + line.line_total, 0));
      return { lines, discount: Number(discountAmount || 0), total: money(Math.max(0,gross-Number(discountAmount||0))), currency: "INR", note: "Preview only. ERP server recalculates authoritative prices and tax when saving." };
    }
    return { success: false, error: "Tool is not enabled." };
  }, [loadProducts, matchProduct, updateDraft, discountAmount]);

  const disconnect = useCallback(async (outcome: "completed" | "failed" = "completed") => {
    if (sessionTimeoutRef.current) { clearTimeout(sessionTimeoutRef.current); sessionTimeoutRef.current = null; }
    const active = sessionRef.current;
    const recordId = sessionRecordIdRef.current;
    sessionRecordIdRef.current = null;
    if (recordId) void fetch(`/api/voice/session/${encodeURIComponent(recordId)}/complete`, { method: "POST", credentials: "same-origin", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ outcome }) }).catch(() => {});
    sessionRef.current = null;
    // Complete the provider interaction before closing the local transport.
    try { await active?.complete?.(); } catch {}
    try { active?.detach?.(); } catch {}
    streamRef.current?.getTracks().forEach(track => track.stop());
    streamRef.current = null;
    if (aliveRef.current) { setConnected(false); setMuted(false); setPhase("Disconnected"); }
  }, []);

  useEffect(() => {
    aliveRef.current = true;
    return () => { aliveRef.current = false; void disconnect(); };
  }, [disconnect]);

  const connect = async () => {
    if (connected || busy) return;
    setBusy(true); setNotice(""); setPhase("Checking access…"); setCaptions([]);
    try {
      // Ask for microphone permission first. A denied permission must not consume a Gemini session allowance.
      setPhase("Requesting microphone…");
      if (!navigator.mediaDevices?.getUserMedia) throw new Error("ఈ browserలో microphone access అందుబాటులో లేదు. Chrome/Edgeలో HTTPS ద్వారా మళ్లీ ప్రయత్నించండి.");
      let media: MediaStream;
      try {
        media = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true }, video: false });
      } catch (micError) {
        const name = micError instanceof DOMException ? micError.name : "";
        if (name === "NotAllowedError" || name === "PermissionDeniedError") throw new Error("Microphone permission ఇవ్వలేదు. Android Settings → Apps → Browser → Permissions → Microphone → Allow చేసి మళ్లీ ప్రయత్నించండి.");
        if (name === "NotFoundError" || name === "DevicesNotFoundError") throw new Error("Microphone కనబడలేదు. Headset తీసి లేదా మరో microphone ఎంచుకుని ప్రయత్నించండి.");
        if (name === "NotReadableError" || name === "TrackStartError") throw new Error("Microphone మరొక appలో ఉపయోగంలో ఉంది. ఆ app మూసి మళ్లీ ప్రయత్నించండి.");
        throw new Error("Microphone ప్రారంభం కాలేదు. Browser permission మరియు device settings చెక్ చేయండి.");
      }
      streamRef.current = media;
      const provision = await fetch("/api/voice/session", { method: "POST", headers: { "Content-Type": "application/json" }, credentials: "same-origin", body: JSON.stringify({ module: "billing", language: "te-IN" }) });
      const payload = await provision.json() as Partial<VoicePayload> & { error?: string };
      if (!provision.ok || !payload.authToken || !payload.interactionId) throw new Error(payload.error || "Could not start Voice AI.");
      sessionRecordIdRef.current = payload.sessionId || null;
      if (!audioRef.current) throw new Error("Audio output is unavailable.");
      const ai = new GoogleGenAI({ apiKey: payload.authToken, apiVersion: "v1beta" });
      const transport = new InteractionWebRTCTransport({ mediaStream: media, audioElement: audioRef.current });
      const session = await ai.interactions.connect(payload.interactionId, { transport, api_version: "v1beta" }, { timeout_ms: 30000 });
      sessionRef.current = session;
      setConnected(true); setPhase("Greeting — స్వాగతం…");
      // Mobile Safari/Android browsers may require an explicit play() after a user gesture.
      void audioRef.current.play().catch(() => {
        if (aliveRef.current) setNotice("Audio playback block అయింది. ఈ పేజీపై ఒకసారి tap చేసి మళ్లీ Connect చేయండి.");
      });
      // Start the first assistant turn immediately so the shop greeting is spoken before the operator speaks.
      await session.send({ event_type: "input", content: [{ type: "text", text: `Greet the operator now. Say exactly: “Hello! Welcome to ${String(payload.businessName || "Siva ERP Billing").trim()}.” Then ask: “How can I help you today?” Do not mention setup or technical details.` }] });
      setPhase("Listening — మాట్లాడండి");
      sessionTimeoutRef.current = setTimeout(() => { void disconnect(); setNotice("Voice demo session time limit reached. Start a new session to continue."); }, Math.max(30, Number(payload.maxSessionSeconds || 300)) * 1000);
      void (async () => {
        try {
          let activeSession: any = session;
          let reconnectAttempts = 0;
          while (aliveRef.current && sessionRef.current === activeSession) {
            let reconnectRequested = false;
            for await (const raw of activeSession.receive()) {
              if (!aliveRef.current || sessionRef.current !== activeSession) break;
              const event = raw as any;
            // Live Interactions uses transcript.start/delta/stop; keep legacy event support as a fallback.
            if (event.event_type === "output.transcript.start") {
              transcriptPartsRef.current.set(String(event.transcript_id || crypto.randomUUID()), {
                source: String(event.source || "model"),
                text: ""
              });
            }
            if (event.event_type === "output.transcript.delta" && typeof event.text === "string") {
              const transcriptId = String(event.transcript_id || "");
              const entry = transcriptPartsRef.current.get(transcriptId);
              if (entry) entry.text += event.text;
            }
            if (event.event_type === "output.transcript.stop") {
              const transcriptId = String(event.transcript_id || "");
              const entry = transcriptPartsRef.current.get(transcriptId);
              if (entry?.text) {
                setCaptions(old => [...old.slice(-7), (entry.source === "user" ? "మీరు: " : "AI: ") + entry.text]);
              }
              transcriptPartsRef.current.delete(transcriptId);
            }
            if (event.event_type === "output.transcript.delta" && typeof event.delta === "string") setCaptions(old => [...old.slice(-7), "AI: " + event.delta]);
            if (event.event_type === "input.transcription" && typeof event.text === "string") setCaptions(old => [...old.slice(-7), "మీరు: " + event.text]);
            if (event.event_type === "function_call") {
              const callId = String(event.call_id || "");
              const name = String(event.name || "");
              try {
                const result = await executeTool(name, (event.arguments || event.args || {}) as Record<string, unknown>);
                await activeSession.send({ event_type: "function_result", call_id: callId, name, is_error: false, result });
              } catch (error) {
                await activeSession.send({ event_type: "function_result", call_id: callId, name, is_error: true, result: { error: error instanceof Error ? error.message : "Tool failed." } });
              }
            }
            if (event.event_type === "interaction.requires_reconnection") {
              setPhase("Reconnecting — కనెక్షన్ మళ్లీ కలుపుతున్నాం…");
              reconnectRequested = true;
              break;
            }
            if (event.event_type === "error") {
              const detail = String(event.error?.message || event.error?.code || "Live AI returned an error.");
              setNotice(detail);
              void disconnect("failed");
              break;
            }
            if (event.event_type === "interaction.completed" || event.event_type === "interaction.cancelled") {
              void disconnect("completed");
              setPhase("Session ended");
              break;
            }
          }
          if (!reconnectRequested || !aliveRef.current) break;
          if (++reconnectAttempts > 2) throw new Error("Live Voice connection repeatedly disconnected. Please start a new session.");
          // Google periodically drains WebRTC legs; reuse the same live interaction and microphone stream.
          try { await activeSession.detach?.(); } catch {}
          const reconnectAudio = audioRef.current;
          if (!reconnectAudio || !streamRef.current) throw new Error("Microphone or audio output is no longer available.");
          const reconnectTransport = new InteractionWebRTCTransport({ mediaStream: streamRef.current, audioElement: reconnectAudio });
          activeSession = await ai.interactions.connect(payload.interactionId!, { transport: reconnectTransport, api_version: "v1beta" }, { timeout_ms: 30000 });
          sessionRef.current = activeSession;
          setPhase("Listening — మళ్లీ కనెక్ట్ అయ్యింది");
        }
        } catch (error) {
          if (aliveRef.current) { setNotice(error instanceof Error ? error.message : "Voice connection ended."); await disconnect("failed"); setPhase("Disconnected"); }
        }
      })();
    } catch (error) {
      await disconnect("failed");
      setPhase("Disconnected"); setNotice(error instanceof Error ? error.message : "Could not connect to Live Voice.");
    } finally { finalizingRef.current = false; setBusy(false); }
  };

  const toggleMute = () => {
    const next = !muted;
    sessionRef.current?.transport?.setAudioEnabled?.(!next);
    setMuted(next);
  };

  const grossTotal = money(draft.reduce((sum, line) => sum + line.quantity * Number(line.product.selling_price) * (1 + Number(line.product.tax_rate) / 100), 0));
  const total = money(Math.max(0, grossTotal - Number(discountAmount || 0)));

  const saveBill = async (): Promise<{ success: boolean; invoice?: string; error?: string }> => {
    if (!draft.length || busy || finalizingRef.current) return { success: false, error: "There are no bill items to save or a save is already in progress." };
    finalizingRef.current = true;
    setBusy(true); setNotice(""); setSavedInvoice("");
    try {
      const effectiveMethod = paymentMethod;
      const effectiveStatus = paymentStatus;
      const paymentBreakdown = effectiveMethod === "split" ? [{ method: "cash", amount: Number(cashAmount) }, { method: "upi", amount: Number(upiAmount) }, { method: "card", amount: Number(cardAmount) }, { method: "bank", amount: Number(bankAmount) }, { method: "other", amount: Number(otherAmount) }].filter(x => x.amount > 0) : [];
      const amountPaid = effectiveStatus === "paid" ? total : effectiveStatus === "partial" ? effectiveMethod === "split" ? paymentBreakdown.reduce((sum, x) => sum + x.amount, 0) : Number(partialAmount) : 0;
      const response = await fetch("/api/sales", { method: "POST", headers: { "Content-Type": "application/json" }, credentials: "same-origin", body: JSON.stringify({ items: draft.map(line => ({ productId: line.product.id, quantity: line.quantity })), paymentStatus: effectiveStatus, paymentMethod: effectiveMethod, amountPaid, paymentBreakdown, discount: Number(discountAmount || 0), idempotencyKey: draftIdempotencyKeyRef.current }) });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Bill could not be saved.");
      setSavedInvoice(String(result.sale?.invoice_no || result.invoiceNo || "Bill saved"));
      updateDraft([]);
      setPhase("Bill saved successfully");
      return { success: true, invoice: String(result.sale?.invoice_no || result.invoiceNo || "Bill saved") };
    } catch (error) {
      const message = error instanceof Error ? error.message : "Bill save failed.";
      setNotice(message);
      return { success: false, error: message };
    } finally { setBusy(false); }
  };
  finalizeBillRef.current = async (confirmed: boolean) => {
    if (!confirmed) return { success:false, error:"Payment receipt was not confirmed." };
    if (paymentStatus === "due") return { success:false, error:"No received amount is recorded. Set the payment amount or payment method first." };
    return saveBill();
  };

  return <main className={`voice-stage ${accessibilityMode === "voice-first" ? "voice-accessible" : "voice-visual"}`} aria-label="Siva Live Voice Billing">
    <audio ref={audioRef} autoPlay playsInline />
    <a className="voice-skip" href="#voice-controls">Skip to voice controls</a><header className="voice-topbar"><a href="/" className="voice-back">← ERP Home</a><div><strong>SIVA LIVE VOICE</strong><small>AI Billing Assistant · Paid / Demo access</small></div><a className="voice-back" href="/voice/settings">Voice Settings</a><span className={connected ? "voice-status live" : "voice-status"}>{phase}</span></header>
    <section className="voice-main">
      <div className={connected ? "voice-orb listening" : "voice-orb"} role="img" aria-label={connected ? "Voice assistant connected and listening" : "Voice assistant disconnected"}><div className="voice-orb-core">S</div></div>
      <h1>మాట్లాడండి. బిల్ సిద్ధం చేస్తాను.</h1>
      <p className="voice-subtitle">బ్రాండ్లు అడగండి · స్టాక్ తెలుసుకోండి · వస్తువులు యాడ్ చేయండి · బిల్ మొత్తం వినండి</p>
      <div className="voice-mode-switch" role="group" aria-label="Accessibility mode"><button type="button" aria-pressed={accessibilityMode === "voice-first"} onClick={() => setAccessibilityMode("voice-first")}>Voice-First</button><button type="button" aria-pressed={accessibilityMode === "voice-visual"} onClick={() => setAccessibilityMode("voice-visual")}>Voice + Visual</button></div><div className="voice-controls" id="voice-controls" aria-label="Voice controls">
        {!connected ? <button className="voice-primary" onClick={connect} disabled={busy}>{busy ? "Connecting…" : "🎙 Live Voice Start"}</button> : <><button className="voice-secondary" onClick={toggleMute}>{muted ? "Unmute Mic" : "Mute Mic"}</button><button className="voice-danger" onClick={() => void disconnect()}>End Session</button></>}
      </div>
      <p className="voice-hint">ఉదాహరణ: “మన దగ్గర ఏ బ్రాండ్ బియ్యం ఉన్నాయి?” · “బ్రాండ్ A ఐదు కిలోలు బిల్‌లో వేయి.”</p>
      {notice && <div className="voice-alert" role="alert">{notice}</div>}
      {savedInvoice && <div className="voice-success" role="status">{savedInvoice}</div>}
      <div className="voice-captions" aria-live="polite" aria-atomic="false"><b>Live Conversation</b>{captions.length ? captions.map((line, i) => <p key={i}>{line}</p>) : <p className="muted">మీరు మాట్లాడినప్పుడు conversation captions ఇక్కడ కనిపిస్తాయి.</p>}</div>
    </section>
    <aside className="voice-bill">
      <div className="voice-bill-heading"><div><small>CURRENT DRAFT</small><h2>Bill Preview</h2></div><span>{draft.length} items</span></div>
      {draft.length === 0 ? <p className="muted">Voice ద్వారా items యాడ్ చేయండి.</p> : <div className="voice-lines">{draft.map(line => <div className="voice-line" key={line.product.id}><div><b>{line.product.name}</b><small>{line.quantity} {unitLabel(line.product.unit)} × ₹{money(Number(line.product.selling_price))}</small></div><strong>₹{money(line.quantity * Number(line.product.selling_price) * (1 + Number(line.product.tax_rate) / 100))}</strong></div>)}</div>}
      {Number(discountAmount)>0 && <div className="voice-total"><span>Discount</span><strong>−₹{Number(discountAmount).toFixed(2)}</strong></div>}<div className="voice-total" role="status" aria-live="polite"><span>Estimated Total (incl. tax)</span><strong>₹{total.toFixed(2)}</strong></div>
      <label>Payment Status<select value={paymentStatus} onChange={e => setPaymentStatus(e.target.value)}><option value="due">Due / Pay later</option><option value="paid">Fully paid</option><option value="partial">Partial payment</option></select></label>
      <label>Payment Method<select value={paymentMethod} onChange={e => setPaymentMethod(e.target.value)}><option value="upi">UPI</option><option value="cash">Cash</option><option value="card">Card</option><option value="bank">Bank transfer</option><option value="other">Other</option><option value="split">Split payment</option></select></label>
      {paymentStatus === "partial" && paymentMethod !== "split" && <label>Amount received ₹<input type="number" min="0.01" max={total} step="0.01" value={partialAmount} onChange={e => setPartialAmount(e.target.value)} /></label>}
      {paymentMethod === "split" && <div className="voice-split"><label>Cash ₹<input type="number" min="0" step="0.01" value={cashAmount} onChange={e => setCashAmount(e.target.value)} /></label><label>UPI ₹<input type="number" min="0" step="0.01" value={upiAmount} onChange={e => setUpiAmount(e.target.value)} /></label><label>Card ₹<input type="number" min="0" step="0.01" value={cardAmount} onChange={e => setCardAmount(e.target.value)} /></label><label>Bank ₹<input type="number" min="0" step="0.01" value={bankAmount} onChange={e => setBankAmount(e.target.value)} /></label><label>Other ₹<input type="number" min="0" step="0.01" value={otherAmount} onChange={e => setOtherAmount(e.target.value)} /></label><small>Received: ₹{money(Number(cashAmount || 0) + Number(upiAmount || 0) + Number(cardAmount || 0) + Number(bankAmount || 0) + Number(otherAmount || 0))}</small></div>}
      <button className="voice-save" type="button" aria-label="Save bill using selected payment status" onClick={() => void saveBill()} disabled={!draft.length || busy}>{busy ? "Processing…" : "Save Bill (manual fallback)"}</button>
      <p className="voice-footnote">AI changes only this temporary draft. ERP server verifies price, tax and stock again. Voice-First mode supports spoken cash-received finalization. UPI/card require verified payment integration.</p>
      <p className="voice-footnote">Products loaded: {products.length || "Not loaded yet"} · Voice requires internet.</p>
    </aside>
  </main>;
}
