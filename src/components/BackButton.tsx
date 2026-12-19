"use client";

import { useRouter } from "next/navigation";

type BackButtonProps = { fallbackHref?: string };

export default function BackButton({ fallbackHref = "/" }: BackButtonProps) {
  const router = useRouter();

  function goBack() {
    const referrer = document.referrer;
    if (referrer) {
      try {
        if (new URL(referrer).origin === window.location.origin && window.history.length > 1) {
          router.back();
          return;
        }
      } catch {
        // Use the safe in-app fallback when the referrer cannot be validated.
      }
    }
    router.push(fallbackHref);
  }

  return (
    <button type="button" className="secondary back-button" onClick={goBack} aria-label="Go back">
      <span aria-hidden="true">←</span> Back
    </button>
  );
}
