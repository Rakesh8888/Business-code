"use client";

import { useEffect, useState } from "react";
import QRCode from "qrcode";

type Props = {
  invoiceNo: string;
  grandTotal: number;
  createdAt: string;
  verificationToken: string;
  trackingId: string;
  branchName?: string;
  branchCode?: string;
};

export default function Trace360Receipt(props: Props) {
  const [qrDataUrl, setQrDataUrl] = useState("");
  const [qrError, setQrError] = useState("");

  useEffect(() => {
    let active = true;
    const url = `${window.location.origin}/api/trace360/verify/${encodeURIComponent(props.verificationToken)}`;
    QRCode.toDataURL(url, {
      errorCorrectionLevel: "M",
      margin: 2,
      width: 240,
      color: { dark: "#111827", light: "#FFFFFF" },
    }).then((value) => {
      if (active) setQrDataUrl(value);
    }).catch(() => {
      if (active) setQrError("QR code could not be generated. Use the secure verification link below.");
    });
    return () => { active = false; };
  }, [props.verificationToken]);

  const verifyUrl = `/api/trace360/verify/${encodeURIComponent(props.verificationToken)}`;

  return (
    <section className="card trace360-receipt-card" aria-label="Trace360 bill receipt">
      <div className="trace360-print-area">
        <div className="trace360-receipt-heading">
          <strong>ERP Trace360 · Bill Receipt</strong>
          <span>Invoice: {props.invoiceNo}</span>
        </div>
        <p className="muted small">Tracking ID: {props.trackingId}</p>
        <p className="muted small">Branch: {props.branchCode || "—"} · {props.branchName || "—"}</p>
        <div className="trace360-receipt-total">
          <span>Bill total</span>
          <strong>{new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR" }).format(props.grandTotal)}</strong>
        </div>
        <p className="muted small">Date: {new Date(props.createdAt).toLocaleString("en-IN")}</p>
        <div className="trace360-qr-wrap">
          {qrDataUrl ? <img src={qrDataUrl} width={180} height={180} alt="Scan to verify this bill securely" /> : <span className="muted small">{qrError || "Preparing secure QR code…"}</span>}
        </div>
        <p className="muted small trace360-scan-caption">Scan to verify bill record. Customer details are not displayed.</p>
      </div>
      <div className="trace360-receipt-actions">
        <a className="secondary" href={verifyUrl} target="_blank" rel="noreferrer">Open verification</a>
        <button type="button" className="action" onClick={() => window.print()}>Print receipt</button>
      </div>
    </section>
  );
}
